/** Pollar Server API. The key and the external user id stay in the worker. */

const RAMP_ORIGIN = 'https://server.api.pollar.xyz/v3';
const USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';

/** Machine reason for the public Unavailable sentence. A string union, not an enum. */
export type UnavailableReason =
  | 'no_db'
  | 'missing_token'
  | 'missing_user'
  | `ramp_error:${string}`
  | 'bad_amount'
  | 'partial_row';

export type StepResult = { ok: true } | { ok: false; reason: UnavailableReason };

export type QuoteResult =
  | { ok: true; usdc: number }
  | { ok: false; reason: UnavailableReason | 'too_small' | 'too_large' | 'no_liquidity' };

export interface Ramp {
  routes(): Promise<StepResult>;
  linkWallet(address: string): Promise<StepResult>;
  quote(amountArs: number): Promise<QuoteResult>;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Which blank binding made the client fail closed. */
export function rampMissingReason(env: NodeJS.ProcessEnv = process.env): 'missing_token' | 'missing_user' {
  const token = env.SANDBOX_RAMP_TOKEN?.trim() ?? '';
  if (!token) return 'missing_token';
  return 'missing_user';
}

/**
 * Builds the Pollar client. A blank token or a blank external user id returns
 * null and never calls out. There is no orders call and no bearer header.
 */
export function rampFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl: FetchLike = fetch): Ramp | null {
  const token = env.SANDBOX_RAMP_TOKEN?.trim() ?? '';
  const userId = env.POLLAR_EXTERNAL_USER_ID?.trim() ?? '';
  if (!token || !userId) return null;

  async function call(path: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
    const method = init?.method ?? 'GET';
    const res = await fetchImpl(`${RAMP_ORIGIN}${path}`, {
      method,
      body: init?.body,
      headers: {
        'x-pollar-api-key': token,
        'x-pollar-external-user-id': userId,
        'content-type': 'application/json',
      },
    });
    const body = await res.json().catch(() => null);
    // Path, status, and error code only. Never the token, the wallet, the body, or the user id.
    if (res.status < 200 || res.status >= 300) {
      console.warn(`[pay] ramp ${method} ${path} -> ${res.status} ${errorReason(body) ?? 'no_code'}`);
    }
    return { status: res.status, body };
  }

  return {
    async routes() {
      const res = await call('/ramps/routes?direction=ONRAMP');
      if (res.status < 200 || res.status >= 300) return { ok: false, reason: rampErrorReason(res.status, res.body) };
      return { ok: true };
    },
    async linkWallet(address) {
      const res = await call('/ramps/customers/wallets/SOLANA', {
        method: 'PUT',
        body: JSON.stringify({ address }),
      });
      if (res.status < 200 || res.status >= 300) return { ok: false, reason: rampErrorReason(res.status, res.body) };
      return { ok: true };
    },
    async quote(amountArs) {
      const res = await call('/ramps/quotes', {
        method: 'POST',
        body: JSON.stringify(quoteBody(amountArs)),
      });
      if (res.status < 200 || res.status >= 300) {
        const reason = errorReason(res.body);
        if (reason === 'too_small' || reason === 'too_large' || reason === 'no_liquidity') return { ok: false, reason };
        return { ok: false, reason: rampErrorReason(res.status, res.body) };
      }
      const usdc = parseQuote(res.body);
      if (usdc === null) return { ok: false, reason: 'bad_amount' };
      return { ok: true, usdc };
    },
  };
}

/** The quote is placed in ARS. Pollar wants the amount as a decimal string. */
export function quoteBody(amountArs: number): Record<string, unknown> {
  return {
    direction: 'ONRAMP',
    fiat: { currency: 'ARS', rail: 'BANK_TRANSFER', country: 'AR' },
    asset: { code: 'USDC', identifier: USDC_MINT, chain: 'SOLANA' },
    amount: { value: amountArs.toFixed(2), denomination: 'in' },
  };
}

/** Status and error code only. Never the message, headers, or token. */
export function rampErrorReason(status: number, body: unknown): `ramp_error:${string}` {
  const code = errorReason(body) ?? 'no_code';
  return `ramp_error:${status}:${code}`;
}

/**
 * Reads `amountOut` at the top level or under `data`.
 * A number or a decimal string is accepted. Anything else is null.
 * Older amount fields are used only when `amountOut` is absent.
 */
export function parseQuote(body: unknown): number | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  if ('amountOut' in record) return positiveAmount(record.amountOut);
  const data = record.data;
  if (data && typeof data === 'object' && 'amountOut' in data) {
    return positiveAmount((data as Record<string, unknown>).amountOut);
  }
  return positiveAmount(legacyAmount(record));
}

/** Pollar answers `{ error: { code } }`. A bare string code is read too. */
function errorReason(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const error = record.error;
  if (error && typeof error === 'object') {
    const code = (error as Record<string, unknown>).code;
    if (typeof code === 'string') return code;
  }
  const raw = error ?? record.code ?? record.reason;
  return typeof raw === 'string' ? raw : null;
}

function positiveAmount(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function legacyAmount(record: Record<string, unknown>): unknown {
  const usdc = record.usdc;
  if (usdc && typeof usdc === 'object' && 'amount' in usdc) return (usdc as Record<string, unknown>).amount;
  for (const key of ['usdc', 'amount_out', 'crypto_amount', 'destination_amount']) {
    if (key in record) return record[key];
  }
  return undefined;
}
