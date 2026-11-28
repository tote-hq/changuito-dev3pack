/**
 * Devnet RPC for the custody program. The URL and the resolver secret are
 * never logged. A missing secret skips the send.
 */
import { base58Decode, base58Encode, solanaCloseDecision } from './funding-link.ts';
import { parseVaultAccount, type ParsedVault } from './custody.ts';
import {
  attachSignature,
  buildResolverTransaction,
  findProgramAddress,
  signMessage,
} from './custody-tx.ts';

type FetchImpl = typeof fetch;

export async function recentBlockhash(rpcUrl: string, fetchImpl: FetchImpl = fetch): Promise<Uint8Array> {
  const body = await rpc(rpcUrl, 'getLatestBlockhash', [{ commitment: 'confirmed' }], fetchImpl);
  const hash = (body as { result?: { value?: { blockhash?: unknown } } }).result?.value?.blockhash;
  if (typeof hash !== 'string') throw new Error('no blockhash');
  const bytes = base58Decode(hash);
  if (bytes.length !== 32) throw new Error('no blockhash');
  return bytes;
}

export async function sendConfirmed(rpcUrl: string, transaction: string, fetchImpl: FetchImpl = fetch): Promise<string> {
  const sent = await rpc(
    rpcUrl,
    'sendTransaction',
    [transaction, { encoding: 'base64', preflightCommitment: 'confirmed' }],
    fetchImpl,
  );
  const signature = (sent as { result?: unknown }).result;
  if (typeof signature !== 'string' || !signature) throw new Error('send failed');
  for (let i = 0; i < 30; i += 1) {
    const status = await rpc(
      rpcUrl,
      'getSignatureStatuses',
      [[signature], { searchTransactionHistory: true }],
      fetchImpl,
    );
    const row = (status as { result?: { value?: Array<{ err?: unknown; confirmationStatus?: string } | null> } }).result
      ?.value?.[0];
    if (row?.err) throw new Error('transaction failed');
    if (row?.confirmationStatus === 'confirmed' || row?.confirmationStatus === 'finalized') return signature;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('unconfirmed');
}

export async function fetchVault(
  env: { SOLANA_ESCROW_ID?: string; SOLANA_RPC_URL?: string },
  orderId: Uint8Array,
  fetchImpl: FetchImpl = fetch,
): Promise<ParsedVault | null> {
  const programId = env.SOLANA_ESCROW_ID?.trim();
  const rpcUrl = env.SOLANA_RPC_URL?.trim();
  if (!programId || !rpcUrl) return null;
  const program = base58Decode(programId);
  if (program.length !== 32) return null;
  const vault = findProgramAddress([Buffer.from('vault'), orderId], program).address;
  const body = await rpc(rpcUrl, 'getAccountInfo', [base58Encode(vault), { encoding: 'base64' }], fetchImpl);
  const value = (body as { result?: { value?: { owner?: unknown; data?: unknown } | null } }).result?.value;
  if (!value || value.owner !== programId) return null;
  const data = value.data;
  if (!Array.isArray(data) || typeof data[0] !== 'string') return null;
  return parseVaultAccount(Uint8Array.from(Buffer.from(data[0], 'base64')));
}

export async function usdcBaseUnits(rpcUrl: string, wallet: string, mint: string, fetchImpl: FetchImpl = fetch): Promise<bigint | null> {
  const body = await rpc(rpcUrl, 'getTokenAccountsByOwner', [wallet, { mint }, { encoding: 'jsonParsed' }], fetchImpl);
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

export async function solLamports(rpcUrl: string, wallet: string, fetchImpl: FetchImpl = fetch): Promise<number | null> {
  const body = await rpc(rpcUrl, 'getBalance', [wallet, { commitment: 'confirmed' }], fetchImpl);
  const value = (body as { result?: { value?: unknown } }).result?.value;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
  return value;
}

/**
 * Settle or refund. `solanaCloseDecision` has to return send before a
 * transaction is built. The vault is read first; a vault that is not Locked
 * is not sent.
 */
export async function sendClose(input: {
  kind: 'settle' | 'refund';
  orderId: Uint8Array;
  buyer: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchImpl;
}): Promise<
  | { sent: false; reason: 'skip' | 'refuse' | 'not_locked'; vaultStatus: ParsedVault['status'] | null }
  | { sent: true; signature: string }
> {
  const env = input.env ?? process.env;
  const decision = solanaCloseDecision(
    {
      SOLANA_RESOLVER_SECRET: env.SOLANA_RESOLVER_SECRET,
      SOLANA_ESCROW_ID: env.SOLANA_ESCROW_ID,
      SOLANA_RPC_URL: env.SOLANA_RPC_URL,
    },
    [input.buyer],
  );
  if (decision !== 'send') return { sent: false, reason: decision === 'refuse' ? 'refuse' : 'skip', vaultStatus: null };
  const programId = env.SOLANA_ESCROW_ID?.trim() ?? '';
  const rpcUrl = env.SOLANA_RPC_URL?.trim() ?? '';
  if (!programId || !rpcUrl) return { sent: false, reason: 'skip', vaultStatus: null };
  const vault = await fetchVault(
    { SOLANA_ESCROW_ID: programId, SOLANA_RPC_URL: rpcUrl },
    input.orderId,
    input.fetchImpl,
  );
  if (!vault || vault.status !== 'locked') {
    return { sent: false, reason: 'not_locked', vaultStatus: vault?.status ?? null };
  }
  const program = base58Decode(programId);
  const address = findProgramAddress([Buffer.from('vault'), vault.order], program).address;
  const built = buildResolverTransaction({
    kind: input.kind,
    programId,
    recentBlockhash: await recentBlockhash(rpcUrl, input.fetchImpl),
    vault: address,
    order: vault.order,
    buyer: vault.buyer,
  });
  const signature = signMessage(built.message, env.SOLANA_RESOLVER_SECRET!.trim());
  const signed = attachSignature(built.transaction, signature);
  const tx = await sendConfirmed(rpcUrl, signed, input.fetchImpl);
  return { sent: true, signature: tx };
}

async function rpc(url: string, method: string, params: unknown, fetchImpl: FetchImpl): Promise<unknown> {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error('rpc failed');
  const body = (await res.json()) as { error?: { message?: string } };
  if (body.error) throw new Error('rpc failed');
  return body;
}
