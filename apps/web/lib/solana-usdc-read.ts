import { USDC_MINT } from './funding-link.ts';
import { SOLANA_RPC } from './security-headers.ts';

export { SOLANA_RPC };

const USDC_BASE = 1_000_000n;

/**
 * The shopper's Circle devnet USDC, read in the browser.
 * The Worker route stays, but a hop that answers `{ usdc: null }` must not
 * be what the header shows. A thrown request is null, same as an RPC error,
 * so a failed read is never turned into zero.
 */
export async function readSolanaUsdcBase(wallet: string, fetchImpl: typeof fetch = fetch): Promise<bigint | null> {
  try {
    const res = await fetchImpl(SOLANA_RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [wallet, { mint: USDC_MINT }, { encoding: 'jsonParsed' }],
      }),
    });
    const body = await res.json().catch(() => null);
    return usdcBaseFromRpc(body);
  } catch {
    return null;
  }
}

export async function readSolanaUsdc(wallet: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const base = await readSolanaUsdcBase(wallet, fetchImpl);
  if (base === null) return null;
  return Number(base) / Number(USDC_BASE);
}

function usdcBaseFromRpc(body: unknown): bigint | null {
  if (!body || typeof body !== 'object') return null;
  if ('error' in body && (body as { error?: unknown }).error) return null;
  const value = (body as { result?: { value?: unknown } }).result?.value;
  if (!Array.isArray(value)) return null;
  let total = 0n;
  for (const row of value) {
    const amount = (
      row as { account?: { data?: { parsed?: { info?: { tokenAmount?: { amount?: unknown } } } } } }
    ).account?.data?.parsed?.info?.tokenAmount?.amount;
    if (typeof amount !== 'string' || !/^\d+$/.test(amount)) return null;
    total += BigInt(amount);
  }
  return total;
}
