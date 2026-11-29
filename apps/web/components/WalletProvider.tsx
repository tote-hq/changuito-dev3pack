'use client';

import { WalletType } from '@pollar/core';
import { PollarProvider } from '@pollar/react';
import '@pollar/react/styles.css';
import { useCallback, useState } from 'react';

import { gatedFreighter } from '../lib/freighter-gate.ts';
import { LOGIN_NETWORK, pollarApiKey, pollarEnabled, pollarEnabledOn, pollarNetwork } from '../lib/pollar.ts';
import { E2eCheckoutWallet } from './E2eCheckoutWallet';
import { ModeSync } from './ModeSync';
import { useNetwork } from './NetworkProvider';
import { PollarSpanish } from './PollarSpanish';
import { WalletBridge } from './WalletBridge';

// Freighter next to email / Google: WalletType.FREIGHTER = 'freighter-native'.
void WalletType.FREIGHTER;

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
 * Freighter is registered next to the built-in methods (email / Google), gated
 * so an extension pointed at the wrong network cannot open a session.
 *
 * During a production build Pollar logs "PollarClient constructor() called
 * server-side" once per prerendered page. That is expected and harmless: the
 * SDK warns rather than throws, and the instance the server builds is thrown
 * away with the HTML — the browser constructs its own at hydration. Rendering
 * the provider only on the client would change the tree shape between server
 * and client and buy a hydration mismatch instead.
 */
export function WalletProvider({ children }: { children: React.ReactNode }) {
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
    <PollarMount key={net} network={net}>
      {children}
    </PollarMount>
  );
}

function PollarMount({ network, children }: { network: 'testnet' | 'mainnet'; children: React.ReactNode }) {
  const [mismatch, setMismatch] = useState<string | null>(null);
  const onMismatch = useCallback((message: string) => setMismatch(message), []);

  return (
    <PollarProvider
      client={{
        apiKey: pollarApiKey(network),
        stellarNetwork: pollarNetwork(network),
        walletAdapters: [gatedFreighter(network)],
      }}
    >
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
