/**
 * Copied from apps/web/lib/wallet-signers.ts.
 *
 * `--experimental-strip-types` cannot import across workspace packages by
 * relative path, so the pay app keeps this copy. It is the same helper, not
 * a second wallet stack. It signs on solana:devnet and does not broadcast.
 */

/** The slice that can sign a Solana transaction without broadcasting it. */
export interface SolanaSignClient {
  getWalletType(): string | null;
  getWalletAdapter(id: string): {
    signSolanaTransaction?: (transaction: Uint8Array, chain?: string) => Promise<Uint8Array>;
    signMessage?: (message: Uint8Array) => Promise<{ signature: Uint8Array }>;
  } | null;
}

/** True when the attached adapter can sign a Solana transaction. */
export function canSignSolanaFrom(client: SolanaSignClient): boolean {
  try {
    const id = client.getWalletType();
    if (!id) return false;
    const adapter = client.getWalletAdapter(id);
    return typeof adapter?.signSolanaTransaction === 'function';
  } catch {
    return false;
  }
}

/**
 * Signs the bytes and returns them. Pollar does not broadcast this call.
 * Chain is devnet: the custody program is deployed there.
 */
export async function signSolanaTransactionWith(client: SolanaSignClient, transactionBase64: string): Promise<string> {
  const id = client.getWalletType();
  if (!id) throw new Error('external');
  const adapter = client.getWalletAdapter(id);
  const sign = adapter?.signSolanaTransaction;
  if (!adapter || typeof sign !== 'function') throw new Error('external');
  const bytes = Uint8Array.from(Buffer.from(transactionBase64, 'base64'));
  const signed = await sign.call(adapter, bytes, 'solana:devnet');
  return Buffer.from(signed).toString('base64');
}
