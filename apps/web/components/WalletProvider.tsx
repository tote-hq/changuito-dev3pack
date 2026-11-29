'use client';

import { PollarProvider } from '@pollar/react';
import '@pollar/react/styles.css';
import { useCallback, useState } from 'react';

import type { ChainFlags } from '../lib/custody.ts';
import { createLoginClient } from '../lib/pollar-login.ts';
import { LOGIN_NETWORK, pollarEnabled, pollarEnabledOn } from '../lib/pollar.ts';
import { E2eCheckoutWallet } from './E2eCheckoutWallet';
import { ModeSync } from './ModeSync';
import { useNetwork } from './NetworkProvider';
import { PollarSpanish } from './PollarSpanish';
import { WalletBridge } from './WalletBridge';

/**
 * Wraps the app in Pollar, or doesn't.
 *
 * `pollarEnabled` reads a build-time constant (NEXT_PUBLIC_ variables are
 * inlined), so each branch is fixed for the life of the bundle. Without a key
 * the children render exactly as they are: chat, search and cart all work, and
 * only the paying half is missing.
 *
 * ## Remount on the chosen login key, never on the session-derived network
 *
 * A Pollar dashboard key is network-scoped, so mainnet and testnet are two
 * clients holding two sessions. The sign-in chooser picks the key *before*
 * login, and `key={mountNetwork}` remounts that client while the shopper is
 * still signed out. That is the correct remount.
 *
 * The hang loop is remounting on `network` from ModeSync: signing in changes
 * the session-derived network, a `key` on that value remounts the provider,
 * remounting drops the session, and the shopper is back in preview, able to
 * sign in again, forever. `mountNetwork` is independent of that value and
 * does not change when the session appears.
 *
 * Which external wallets appear comes from the config-table chain flags
 * (`chains`), the same read as the rest of the shop. Stellar on registers
 * the gated Freighter (Albedo stays, because core adds it). Solana on
 * registers the Wallet Standard adapters (Phantom, Solflare, Backpack).
 * Stellar off drops Freighter and Albedo, which core would otherwise keep.
 *
 * During a production build Pollar logs "PollarClient constructor() called
 * server-side" once per prerendered page. That is expected and harmless: the
 * SDK warns rather than throws, and the instance the server builds is thrown
 * away with the HTML — the browser constructs its own at hydration. Rendering
 * the provider only on the client would change the tree shape between server
 * and client and buy a hydration mismatch instead. The Solana factory returns
 * [] without `window`, so the browser's first render is the one that lists
 * installed wallets. The client is built in `useState` because PollarProvider
 * locks whatever client it sees first.
 */
export function WalletProvider({ children, chains }: { children: React.ReactNode; chains: ChainFlags }) {
  // Hook order is fixed: this hook always runs, then the branches below.
  const { mountNetwork } = useNetwork();
  // Literal member reads so Next inlines both. A helper-only read would ship
  // the production value (unset) into the dev bundle and the harness would
  // never mount. The helper in lib/e2e-checkout.ts is the same condition.
  const harness =
    process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_E2E_CHECKOUT === '1';
  if (harness) return <E2eCheckoutWallet>{children}</E2eCheckoutWallet>;
  const net = pollarEnabledOn(mountNetwork) ? mountNetwork : LOGIN_NETWORK;
  if (!pollarEnabled || net === null) return <>{children}</>;

  return (
    <PollarMount key={net} network={net} chains={chains}>
      {children}
    </PollarMount>
  );
}

function PollarMount({
  network,
  chains,
  children,
}: {
  network: 'testnet' | 'mainnet';
  chains: ChainFlags;
  children: React.ReactNode;
}) {
  const [mismatch, setMismatch] = useState<string | null>(null);
  const onMismatch = useCallback((message: string) => setMismatch(message), []);
  const [client] = useState(() => createLoginClient(network, chains));

  return (
    <PollarProvider client={client}>
      <PollarSpanish />
      <ModeSync loginNetwork={network} onMismatch={onMismatch} />
      {mismatch ? (
        <p className="wallet-error" role="alert" data-testid="network-mismatch">
          {mismatch}
        </p>
      ) : null}
      <WalletBridge>{children}</WalletBridge>
    </PollarProvider>
  );
}
