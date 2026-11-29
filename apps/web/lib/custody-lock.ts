import { findProgramAddress } from './custody-tx.ts';
import { parseVaultAccount, type ParsedVault } from './custody.ts';
import { base58Decode, base58Encode, USDC_MINT } from './funding-link.ts';
import { solanaRpc, solanaRpcSleep, SolanaRpcError } from './solana-rpc-client.ts';

/**
 * The shopper's lock, up to Pollar's signature.
 *
 * `sign` is `wallet.signSolanaTransaction`. This file does not talk to a
 * second wallet stack and it does not broadcast before that call. A missing
 * balance is unknown: it does not cancel the signature. A blockhash is always
 * read fresh, with retries, and never from the cache.
 */

export const RPC_BUSY_COPY = {
  en: 'Solana devnet is busy, try again in a few seconds',
  es: 'La red de Solana está ocupada, probá de nuevo en unos segundos',
} as const;

export type LockPrepare =
  | { kind: 'transaction'; transaction: string }
  | { kind: 'already' }
  | { kind: 'fail' };

export type LockSignResult =
  | { ok: true; signed: string }
  | { ok: true; skipped: true }
  | {
      ok: false;
      reason: 'insufficient' | 'fee' | 'rate_limited' | 'no_blockhash' | 'no_transaction';
      status?: number;
    };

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

/** A thrown read and a null read are both "unknown". Neither one blocks signing. */
async function readUnknown<T>(read: () => Promise<T | null>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

async function blockhash(): Promise<{ ok: true; recentBlockhash: string } | { ok: false; status?: number; rateLimited: boolean }> {
  try {
    const result = await solanaRpc('getLatestBlockhash', [{ commitment: 'confirmed' }], {
      fresh: true,
      retries: 4,
      ttlMs: 0,
    });
    const hash = (result as { value?: { blockhash?: unknown } } | null)?.value?.blockhash;
    if (typeof hash !== 'string' || hash.length === 0) return { ok: false, rateLimited: false };
    const bytes = base58Decode(hash);
    if (bytes.length !== 32) return { ok: false, rateLimited: false };
    return { ok: true, recentBlockhash: hash };
  } catch (err) {
    if (err instanceof SolanaRpcError) {
      console.warn(`solana rpc getLatestBlockhash status=${err.status}`);
      return { ok: false, status: err.status, rateLimited: err.rateLimited };
    }
    console.warn('solana rpc getLatestBlockhash status=0');
    return { ok: false, status: 0, rateLimited: false };
  }
}

export async function lockAndSignCustody(input: {
  buyer: string;
  sign: (transactionBase64: string) => Promise<string>;
  prepare: (recentBlockhash: string) => Promise<LockPrepare>;
  lockAmount?: bigint | null;
}): Promise<LockSignResult> {
  const usdc = await readUnknown(() =>
    solanaRpc('getTokenAccountsByOwner', [input.buyer, { mint: USDC_MINT }, { encoding: 'jsonParsed' }], {
      fresh: true,
      retries: 0,
      ttlMs: 0,
    }).then(usdcBaseFromResult),
  );
  const lamports = await readUnknown(() =>
    solanaRpc('getBalance', [input.buyer, { commitment: 'confirmed' }], {
      fresh: true,
      retries: 0,
      ttlMs: 0,
    }).then(lamportsFromResult),
  );
  if (input.lockAmount != null && usdc !== null && usdc < input.lockAmount) return { ok: false, reason: 'insufficient' };
  if (lamports === 0) return { ok: false, reason: 'fee' };

  const hash = await blockhash();
  if (!hash.ok) {
    return hash.rateLimited
      ? { ok: false, reason: 'rate_limited', status: hash.status }
      : { ok: false, reason: 'no_blockhash', status: hash.status };
  }

  const prepared = await input.prepare(hash.recentBlockhash);
  if (prepared.kind === 'already') return { ok: true, skipped: true };
  if (prepared.kind !== 'transaction') return { ok: false, reason: 'no_transaction' };
  const signed = await input.sign(prepared.transaction);
  return { ok: true, signed };
}


/** Broadcast and confirmation through the shared client, so a 429 waits instead of bursting. */
export async function sendConfirmedViaRpc(transaction: string): Promise<string> {
  const sent = await solanaRpc(
    'sendTransaction',
    [transaction, { encoding: 'base64', preflightCommitment: 'confirmed' }],
    { fresh: true, retries: 4, ttlMs: 0 },
  );
  if (typeof sent !== 'string' || !sent) throw new Error('send failed');
  for (let i = 0; i < 30; i += 1) {
    const status = await solanaRpc('getSignatureStatuses', [[sent], { searchTransactionHistory: true }], {
      fresh: true,
      retries: 3,
      ttlMs: 0,
    });
    const row = (status as { value?: Array<{ err?: unknown; confirmationStatus?: string } | null> } | null)?.value?.[0];
    if (row?.err) throw new Error('transaction failed');
    if (row?.confirmationStatus === 'confirmed' || row?.confirmationStatus === 'finalized') return sent;
    await solanaRpcSleep(1_000);
  }
  throw new Error('unconfirmed');
}

export async function fetchVaultViaRpc(programId: string, orderId: Uint8Array): Promise<ParsedVault | null> {
  const id = programId.trim();
  if (!id) return null;
  let program: Uint8Array;
  try {
    program = base58Decode(id);
  } catch {
    return null;
  }
  if (program.length !== 32) return null;
  const vault = findProgramAddress([new TextEncoder().encode('vault'), orderId], program).address;
  const result = await solanaRpc('getAccountInfo', [base58Encode(vault), { encoding: 'base64' }], {
    fresh: true,
    retries: 3,
    ttlMs: 0,
  });
  const value = (result as { value?: { owner?: unknown; data?: unknown } | null } | null)?.value;
  if (!value || value.owner !== id) return null;
  const data = value.data;
  if (!Array.isArray(data) || typeof data[0] !== 'string') return null;
  return parseVaultAccount(Uint8Array.from(Buffer.from(data[0], 'base64')));
}
