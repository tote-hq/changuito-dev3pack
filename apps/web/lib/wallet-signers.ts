/**
 * Wallet signing for auth entries and classic transactions, as pure functions.
 *
 * The React hook in `use-wallet-signers.ts` is a thin wrapper around these.
 * Unit tests call them with a fake client — Node's strip-types runner cannot
 * resolve React, and a signing result must be branchable without a DOM.
 *
 * Both call sites return a result the caller can switch on. A user rejection
 * (or any thrown error from the wallet) becomes `{ status: 'error' }`; nothing
 * here rethrows.
 */

/** What {@link signAuthEntryWith} returns. Mirrors Pollar's SignAuthEntryOutcome. */
export type AuthEntryResult =
  | { status: 'signed'; signedAuthEntry: string }
  | { status: 'error'; details?: string };

/** What {@link signTransactionWith} returns. Mirrors Pollar's SignOutcome. */
export type TxSignResult =
  | { status: 'signed'; signedXdr: string }
  | { status: 'error'; details?: string; code?: string; message?: string };

/** External when Pollar has an adapter attached; custodial when it does not. */
export type WalletKind = 'external' | 'custodial';

/** The slice of PollarClient these helpers need. */
export interface WalletSignClient {
  /**
   * Adapter id for an external wallet, or null for a custodial one.
   * Mirrors `PollarClient.getWalletType`.
   */
  getWalletType(): string | null;
  signAuthEntry(
    entryXdr: string,
    options: { validUntilLedger: number },
  ): Promise<AuthEntryResult>;
  /**
   * Pollar names this `signTx`. The hook exposes it as `signTransaction` so
   * callers (#6) do not have to know Pollar's internal name.
   */
  signTx(unsignedXdr: string): Promise<TxSignResult>;
}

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

/** SIWS fallback: raw ed25519 over the login message. Returns a base64 signature. */
export async function signSiwsMessage(client: SolanaSignClient, message: string): Promise<string | null> {
  try {
    const id = client.getWalletType();
    if (!id) return null;
    const adapter = client.getWalletAdapter(id);
    const sign = adapter?.signMessage;
    if (!adapter || typeof sign !== 'function') return null;
    const signed = await sign.call(adapter, new TextEncoder().encode(message));
    const signature = signed?.signature;
    if (!(signature instanceof Uint8Array) || signature.length !== 64) return null;
    let binary = '';
    for (const byte of signature) binary += String.fromCharCode(byte);
    return btoa(binary);
  } catch {
    return null;
  }
}

function asErrorDetails(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A named adapter is an external wallet. No adapter is custodial. */
export function walletKindFrom(client: Pick<WalletSignClient, 'getWalletType'>): WalletKind {
  return client.getWalletType() ? 'external' : 'custodial';
}

/**
 * Sign a Soroban authorization entry (Channels fee-payer path, #2).
 *
 * `validUntilLedger` is required by Pollar for the custodial path; Freighter
 * sets its own expiration and ignores it.
 */
export async function signAuthEntryWith(
  client: WalletSignClient,
  entryXdr: string,
  options: { validUntilLedger: number },
): Promise<AuthEntryResult> {
  try {
    return await client.signAuthEntry(entryXdr, options);
  } catch (err) {
    return { status: 'error', details: asErrorDetails(err) };
  }
}

/**
 * Sign a classic / Soroban transaction envelope (sponsored account + trustline, #6).
 */
export async function signTransactionWith(
  client: WalletSignClient,
  unsignedXdr: string,
): Promise<TxSignResult> {
  try {
    return await client.signTx(unsignedXdr);
  } catch (err) {
    return { status: 'error', details: asErrorDetails(err) };
  }
}
