/**
 * A SIWS login leaves Pollar's Stellar `getWallet()` null. The pubkey is a
 * `getWallets()` entry with `chain: 'SOLANA'`. These helpers keep that pubkey
 * off every Stellar call: escrow, `/api/balance`, the session cookie, and the
 * friendbot faucet.
 */

export const CIRCLE_FAUCET_URL = 'https://faucet.circle.com';

export type ChainWallet = {
  chain?: string | null;
  address?: string | null;
};

/** The first SOLANA entry that has an address. A missing chain is not Solana. */
export function solanaWalletFrom(wallets: readonly ChainWallet[]): string | null {
  for (const wallet of wallets) {
    if (wallet.chain !== 'SOLANA') continue;
    const address = typeof wallet.address === 'string' ? wallet.address.trim() : '';
    if (address.length > 0) return address;
  }
  return null;
}

/** The first STELLAR entry that has an address. */
export function stellarWalletFrom(wallets: readonly ChainWallet[]): string | null {
  for (const wallet of wallets) {
    if (wallet.chain !== 'STELLAR') continue;
    const address = typeof wallet.address === 'string' ? wallet.address.trim() : '';
    if (address.length > 0) return address;
  }
  return null;
}

/**
 * `address` stays the Stellar account. `solanaAddress` is the SOLANA entry.
 * `walletAddress` is Pollar's `getWallet()` result, which is null after SIWS.
 * A pubkey that is the Solana entry is never returned as `address`.
 */
export function sessionAddresses(input: {
  walletAddress: string | null;
  wallets: readonly ChainWallet[];
}): { address: string | null; solanaAddress: string | null } {
  const solanaAddress = solanaWalletFrom(input.wallets);
  const listed = stellarWalletFrom(input.wallets);
  const direct = input.walletAddress?.trim() || null;
  let address = listed ?? (direct && direct !== solanaAddress ? direct : null);
  if (address && solanaAddress && address === solanaAddress) address = null;
  return { address, solanaAddress };
}

export function solanaBalanceUrl(wallet: string): string {
  return `/api/solana-balance?wallet=${encodeURIComponent(wallet)}`;
}

/**
 * Chat treats a Solana pubkey as signed in when there is no Stellar address.
 * `address` stays the G-address so it is never passed into the SEP-53 cookie.
 */
export function chatIdentity(input: {
  authenticated: boolean;
  address: string | null;
  solanaAddress: string | null;
}): { signedIn: boolean; address: string | null; solanaAddress: string | null } {
  const address = input.address?.trim() || null;
  const solanaAddress = input.solanaAddress?.trim() || null;
  return {
    signedIn: input.authenticated && Boolean(address || solanaAddress),
    address,
    solanaAddress,
  };
}

export function sameChainWallets(a: readonly ChainWallet[], b: readonly ChainWallet[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i]?.chain !== b[i]?.chain || a[i]?.address !== b[i]?.address) return false;
  }
  return true;
}

export type WidgetChrome =
  | { kind: 'sign-in' }
  | { kind: 'stellar' }
  | {
      kind: 'solana';
      address: string;
      showSignIn: false;
      showAvatar: true;
      faucetHref: string;
      faucetTarget: '_blank';
      faucetRel: 'noopener noreferrer';
      balanceUrl: string;
      openFaucetConfirm: false;
      callFaucetApi: false;
    };

/**
 * What the header shows. A Solana pubkey with no Stellar address is signed in.
 * The Circle link replaces the Stellar faucet; the balance is the devnet USDC route.
 */
export function widgetChrome(input: {
  address: string | null;
  solanaAddress: string | null;
  preview: boolean;
}): WidgetChrome {
  if (input.address) return { kind: 'stellar' };
  const solana = input.solanaAddress?.trim() || null;
  if (solana) {
    return {
      kind: 'solana',
      address: solana,
      showSignIn: false,
      showAvatar: true,
      faucetHref: CIRCLE_FAUCET_URL,
      faucetTarget: '_blank',
      faucetRel: 'noopener noreferrer',
      balanceUrl: solanaBalanceUrl(solana),
      openFaucetConfirm: false,
      callFaucetApi: false,
    };
  }
  if (input.preview) return { kind: 'stellar' };
  return { kind: 'sign-in' };
}
