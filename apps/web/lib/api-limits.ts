/**
 * Per-address limits and size caps for every /api route.
 *
 * Pages are open to any client, so the cost controls live here instead of in
 * a user agent block. Nothing in this file imports node:crypto or the
 * database, because the edge middleware calls it on each API request.
 *
 * The limiters are Workers Rate Limiting bindings (see cloudflare.config.ts).
 * The Worker entry stores them on globalThis. A host without the bindings,
 * such as local dev or a test, falls back to a counter in this isolate, which
 * is weaker but still stops a burst.
 */

export type ApiClass = 'chat' | 'sensitive' | 'game' | 'api';

/** Requests per address per minute. cloudflare.config.ts declares the same numbers. */
export const RATE_PER_MINUTE: Readonly<Record<ApiClass, number>> = {
  /** Every call can run the model. */
  chat: 8,
  /** Writes that move money, wallets, sessions or orders. */
  sensitive: 30,
  /** The public minute. An agent plays two calls per step, so this is generous. */
  game: 1500,
  /** Everything else under /api. */
  api: 240,
};

/** Largest request body each class accepts, in bytes. */
export const MAX_BODY_BYTES: Readonly<Record<ApiClass, number>> = {
  /** A message of 4000 characters plus a photo of up to 800000 characters. */
  chat: 1_048_576,
  sensitive: 65_536,
  game: 16_384,
  api: 262_144,
};

/** Model turns per address per hour, for guests and signed-in shoppers alike. */
export const CHAT_PER_IP_PER_HOUR = 40;

/** Model turns for everyone together, per day. The model bill stops here. */
export const CHAT_GLOBAL_PER_DAY = 3000;

/** Binding names on the Worker. */
export const RATE_BINDINGS: Readonly<Record<ApiClass, string>> = {
  chat: 'RATE_CHAT',
  sensitive: 'RATE_SENSITIVE',
  game: 'RATE_GAME',
  api: 'RATE_API',
};

const SENSITIVE_PREFIXES = [
  '/api/checkout',
  '/api/custody',
  '/api/deposit',
  '/api/faucet',
  '/api/solana-settle',
  '/api/session',
  '/api/order',
  '/api/orders',
  '/api/settle',
  '/api/account',
  '/api/funding-link',
  '/api/cart',
  '/api/human',
  '/api/contracts',
  '/api/sponsor',
  '/api/quote',
];

/** Reads (GET, HEAD, OPTIONS) are polled by the pages, so only writes count as sensitive. */
export function apiClass(pathname: string, method = 'GET'): ApiClass {
  if (pathname === '/api/chat') return 'chat';
  if (pathname === '/api/game' || pathname.startsWith('/api/game/')) return 'game';
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return 'api';
  for (const prefix of SENSITIVE_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return 'sensitive';
  }
  return 'api';
}

/** The chat is open to any client. Its cost is capped by the limits above and the chat budget. */
export function isOpenChat(pathname: string, method: string): boolean {
  return pathname === '/api/chat' && (method === 'POST' || method === 'OPTIONS');
}

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** A fixed window kept in this isolate. Used when no binding is present. */
export function memoryRateLimiter(limit: number, windowMs = 60_000, now: () => number = Date.now): RateLimiter {
  const hits = new Map<string, { n: number; end: number }>();
  return {
    async limit({ key }) {
      const t = now();
      if (hits.size > 2048) for (const [k, v] of hits) if (v.end <= t) hits.delete(k);
      const hit = hits.get(key);
      if (!hit || hit.end <= t) {
        hits.set(key, { n: 1, end: t + windowMs });
        return { success: true };
      }
      hit.n += 1;
      return { success: hit.n <= limit };
    },
  };
}

type Limiters = Partial<Record<ApiClass, RateLimiter>>;

/** Worker entry: copy the bindings once per request so middleware and routes can read them. */
export function installRateLimiters(env: unknown): void {
  const found: Limiters = {};
  for (const cls of Object.keys(RATE_BINDINGS) as ApiClass[]) {
    const binding = (env as Record<string, unknown> | null | undefined)?.[RATE_BINDINGS[cls]] as RateLimiter | undefined;
    if (binding && typeof binding.limit === 'function') found[cls] = binding;
  }
  (globalThis as { __chgRateLimiters?: Limiters }).__chgRateLimiters = found;
}

const fallback: Limiters = {};

function limiterFor(cls: ApiClass): RateLimiter {
  const bound = (globalThis as { __chgRateLimiters?: Limiters }).__chgRateLimiters?.[cls];
  if (bound) return bound;
  fallback[cls] ??= memoryRateLimiter(RATE_PER_MINUTE[cls]);
  return fallback[cls]!;
}

/** For tests: forget the isolate counters and any installed bindings. */
export function resetRateLimiters(): void {
  for (const cls of Object.keys(fallback) as ApiClass[]) delete fallback[cls];
  delete (globalThis as { __chgRateLimiters?: Limiters }).__chgRateLimiters;
}

/**
 * The caller's address from the header Cloudflare writes. X-Forwarded-For is
 * whatever the client typed, so it is never read.
 */
export function clientAddress(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

function json(status: number, body: Record<string, unknown>, extra: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store', ...extra } });
}

export function tooManyRequests(): Response {
  return json(
    429,
    { error: 'rate_limited', message: 'Demasiadas solicitudes seguidas. Probá de nuevo en un minuto.' },
    { 'retry-after': '60' },
  );
}

export function payloadTooLarge(): Response {
  return json(413, { error: 'payload_too_large', message: 'La solicitud es demasiado grande.' });
}

/**
 * The size check, then the rate check. Returns the refusal, or null to go on.
 * A limiter that throws lets the request through: a broken counter must not
 * take the shop down, and the chat has its own budget behind this.
 */
export async function guardApi(req: Request, pathname: string): Promise<Response | null> {
  const cls = apiClass(pathname, req.method);
  const declared = req.headers.get('content-length');
  if (declared !== null) {
    const size = Number(declared);
    if (!Number.isFinite(size) || size < 0 || size > MAX_BODY_BYTES[cls]) return payloadTooLarge();
  }
  try {
    const { success } = await limiterFor(cls).limit({ key: `${cls}:${clientAddress(req)}` });
    if (!success) return tooManyRequests();
  } catch (error) {
    console.error('[api-limits] limiter failed, letting the request through:', error);
  }
  return null;
}

/**
 * Read a JSON body without trusting Content-Length. Stops reading and returns
 * null as soon as the body passes `max` bytes, so a chunked upload cannot
 * buffer megabytes first.
 */
export async function readJsonCapped(req: Request, max: number): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  const reader = req.body?.getReader();
  if (!reader) return { ok: false, status: 400 };
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: false, status: 400 };
  }
}
