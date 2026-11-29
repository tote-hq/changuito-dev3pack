import { SOLANA_RPC } from './security-headers.ts';

/**
 * One browser JSON-RPC client for the public devnet URL.
 *
 * Card, rail, header and the funding poll used to each call
 * api.devnet.solana.com on their own interval. The public node answers 429
 * with Retry-After, and a lock that treated that as a hard failure never
 * reached Pollar. Cache, in-flight dedupe and a shared cooldown live here so
 * those callers collapse onto one fetch.
 */

const DEFAULT_TTL_MS = 8_000;
const BACKOFF_CAP_MS = 10_000;

export class SolanaRpcError extends Error {
  status: number;
  rateLimited: boolean;

  constructor(message: string, status: number, rateLimited: boolean) {
    super(message);
    this.name = 'SolanaRpcError';
    this.status = status;
    this.rateLimited = rateLimited;
  }
}

interface CacheEntry {
  value: unknown;
  at: number;
}

interface RpcDeps {
  fetch: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  visibility: () => string;
}

export interface SolanaRpcOpts {
  fresh?: boolean;
  ttlMs?: number;
  retries?: number;
  /** Injected fetch for readers that already take one. Skips the shared cache. */
  fetchImpl?: typeof fetch;
}

function defaultVisibility(): string {
  if (typeof document === 'undefined') return 'visible';
  return document.visibilityState;
}

function defaultDeps(): RpcDeps {
  return {
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    visibility: defaultVisibility,
  };
}

let deps: RpcDeps = defaultDeps();
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
let cooldownUntil = 0;

export function __setSolanaRpcDeps(next: Partial<RpcDeps>): void {
  deps = {
    fetch: next.fetch ?? deps.fetch,
    now: next.now ?? deps.now,
    sleep: next.sleep ?? deps.sleep,
    visibility: next.visibility ?? deps.visibility,
  };
}

export function __resetSolanaRpc(): void {
  cache.clear();
  inflight.clear();
  cooldownUntil = 0;
  deps = defaultDeps();
}

function cacheKey(method: string, params: unknown): string {
  return method + JSON.stringify(params);
}

function backoffMs(attempt: number): number {
  const base = Math.min(1_000 * 2 ** attempt, BACKOFF_CAP_MS);
  const jitter = Math.floor(Math.random() * Math.min(250, base));
  return Math.min(base + jitter, BACKOFF_CAP_MS);
}

/** Retry-After is seconds when the node sends a number. Otherwise the backoff ladder. */
function delayFor429(header: string | null, attempt: number): number {
  if (header !== null) {
    const seconds = Number(header.trim());
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  }
  return backoffMs(attempt);
}

async function post(method: string, params: unknown, fetchImpl: typeof fetch): Promise<Response> {
  return fetchImpl(SOLANA_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
}

function resultFrom(body: unknown, status: number): unknown {
  if (!body || typeof body !== 'object') throw new SolanaRpcError('rpc failed', status, false);
  if ('error' in body && (body as { error?: unknown }).error) throw new SolanaRpcError('rpc failed', status, false);
  if (!('result' in body)) throw new SolanaRpcError('rpc failed', status, false);
  return (body as { result: unknown }).result;
}

/**
 * One attempt sequence. `retries` is how many times a 429 may be tried again
 * after the first response. The last 429 throws and does not sleep.
 */
async function fetchResult(method: string, params: unknown, fetchImpl: typeof fetch, retries: number): Promise<unknown> {
  let attempt = 0;
  while (true) {
    let res: Response;
    try {
      res = await post(method, params, fetchImpl);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'rpc failed';
      throw new SolanaRpcError(message, 0, false);
    }
    if (res.status === 429) {
      const delay = delayFor429(res.headers.get('retry-after'), attempt);
      cooldownUntil = Math.max(cooldownUntil, deps.now() + delay);
      if (attempt >= retries) throw new SolanaRpcError('rate limited', res.status, true);
      attempt += 1;
      await deps.sleep(delay);
      continue;
    }
    if (!res.ok) throw new SolanaRpcError('rpc failed', res.status, false);
    const body = await res.json().catch(() => null);
    return resultFrom(body, res.status);
  }
}

async function shared(method: string, params: unknown, opts: SolanaRpcOpts | undefined, key: string): Promise<unknown> {
  const fresh = opts?.fresh === true;
  const retries = opts?.retries ?? 0;
  const ttl = opts?.ttlMs ?? DEFAULT_TTL_MS;
  if (fresh && retries > 0 && deps.now() < cooldownUntil) {
    await deps.sleep(cooldownUntil - deps.now());
  }
  const result = await fetchResult(method, params, deps.fetch, retries);
  if (method !== 'getLatestBlockhash') cache.set(key, { value: result, at: deps.now() });
  return result;
}

/**
 * Browser JSON-RPC. Returns the `result` field.
 * `fresh` skips the cache read and still joins an in-flight call with the same key.
 * A blockhash is never written to the cache.
 */
export async function solanaRpc(method: string, params: unknown, opts?: SolanaRpcOpts): Promise<unknown> {
  if (opts?.fetchImpl) return fetchResult(method, params, opts.fetchImpl, opts.retries ?? 0);

  const fresh = opts?.fresh === true;
  const key = cacheKey(method, params);
  if (!fresh) {
    if (deps.visibility() !== 'visible') return cache.get(key)?.value ?? null;
    if (deps.now() < cooldownUntil) return cache.get(key)?.value ?? null;
    const hit = cache.get(key);
    const ttl = opts?.ttlMs ?? DEFAULT_TTL_MS;
    if (hit && deps.now() - hit.at < ttl) return hit.value;
  }

  const pending = inflight.get(key);
  if (pending) return pending;

  const job = shared(method, params, opts, key);
  inflight.set(key, job);
  job.then(
    () => {
      if (inflight.get(key) === job) inflight.delete(key);
    },
    () => {
      if (inflight.get(key) === job) inflight.delete(key);
    },
  );
  return job;
}

/** Poll gaps use the same clock as 429 backoff, so tests can skip the wait. */
export function solanaRpcSleep(ms: number): Promise<void> {
  return deps.sleep(ms);
}
