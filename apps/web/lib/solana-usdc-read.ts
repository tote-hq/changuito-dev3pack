import { USDC_MINT, usdcFromRpc } from './funding-link.ts';
import { SOLANA_RPC } from './security-headers.ts';

export { SOLANA_RPC };

/**
 * The shopper's Circle devnet USDC, read in the browser.
 * The Worker route stays, but a hop that answers `{ usdc: null }` must not
 * be what the header shows. A thrown request is null, same as an RPC error,
 * so a failed read is never turned into zero.
 */
export async function readSolanaUsdc(wallet: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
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
    return usdcFromRpc(body);
  } catch {
    return null;
  }
}
