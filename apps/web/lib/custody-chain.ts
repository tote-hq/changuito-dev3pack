/**
 * Devnet RPC for the custody program. The URL and the resolver secret are
 * never logged. A missing secret skips the send.
 *
 * The shopper reads (blockhash, balances, send, vault) live in custody-rpc.ts
 * and are re-exported for server callers. The resolver close stays here.
 */
import { base58Decode, solanaCloseDecision } from './funding-link.ts';
import type { ParsedVault } from './custody.ts';
import {
  attachSignature,
  buildResolverTransaction,
  findProgramAddress,
  signMessage,
} from './custody-tx.ts';
import { fetchVault, recentBlockhash, sendConfirmed } from './custody-rpc.ts';

export { fetchVault, recentBlockhash, sendConfirmed, solLamports, usdcBaseUnits } from './custody-rpc.ts';

type FetchImpl = typeof fetch;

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
  const vault = await fetchVault({ programId, rpcUrl }, input.orderId, input.fetchImpl);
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
