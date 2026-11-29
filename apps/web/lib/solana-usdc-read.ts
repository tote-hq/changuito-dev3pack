import { USDC_MINT } from './funding-link.ts';
import { SOLANA_RPC } from './security-headers.ts';
import { solanaRpc, type SolanaRpcOpts } from './solana-rpc-client.ts';

export { SOLANA_RPC };

const USDC_BASE = 1_000_000n;

/**
 * The shopper's Circle devnet USDC, read in the browser through the shared RPC
 * client. A thrown request is null, same as an RPC error, so a failed read is
 * never turned into zero. Callers that pass their own fetch keep that fetch
 * and skip the shared cache, which is what the direct-read tests pin.
 */
export async function readSolanaUsdcBase(wallet: string, fetchImpl: typeof fetch = fetch): Promise<bigint | null> {
  try {
    const result = await solanaRpc('getTokenAccountsByOwner', tokenParams(wallet), rpcOpts(fetchImpl));
    return usdcBaseFromResult(result);
  } catch {
    return null;
  }
}

export async function readSolanaUsdc(wallet: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const base = await readSolanaUsdcBase(wallet, fetchImpl);
  if (base === null) return null;
  return Number(base) / Number(USDC_BASE);
}

/** SOL balance for the custody view. Null on any failure, including a 429. */
export async function readSolanaLamports(wallet: string): Promise<number | null> {
  try {
    const result = await solanaRpc('getBalance', [wallet, { commitment: 'confirmed' }], { ttlMs: 8_000 });
    return lamportsFromResult(result);
  } catch {
    return null;
  }
}

function tokenParams(wallet: string): [string, { mint: string }, { encoding: string }] {
  return [wallet, { mint: USDC_MINT }, { encoding: 'jsonParsed' }];
}

function rpcOpts(fetchImpl: typeof fetch): SolanaRpcOpts {
  if (fetchImpl === fetch) return { ttlMs: 8_000 };
  return { fetchImpl, fresh: true, ttlMs: 0, retries: 0 };
}

function usdcBaseFromResult(result: unknown): bigint | null {
  if (!result || typeof result !== 'object') return null;
  const value = (result as { value?: unknown }).value;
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

function lamportsFromResult(result: unknown): number | null {
  if (!result || typeof result !== 'object') return null;
  const value = (result as { value?: unknown }).value;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
  return value;
}
