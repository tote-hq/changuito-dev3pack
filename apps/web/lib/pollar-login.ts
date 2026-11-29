/**
 * The Pollar client the shopper signs in with.
 *
 * `solanaWalletStandardAdapters()` returns [] when `window` is undefined, so
 * this has to run where the browser builds the client (the provider's first
 * render). The server pass is thrown away with the HTML; see WalletProvider.
 */
import { PollarClient } from '@pollar/core';
import { solanaWalletStandardAdapters } from '@pollar/solana-wallet-standard-adapter';

import type { ChainFlags } from './custody.ts';
import type { NetworkId } from './deployments.ts';
import { gatedFreighter } from './freighter-gate.ts';
import { loginWalletAdapters, omitStellarBuiltins } from './login-adapters.ts';
import { pollarApiKey, pollarNetwork } from './pollar.ts';

export function createLoginClient(network: NetworkId, flags: ChainFlags): PollarClient {
  const client = new PollarClient({
    apiKey: pollarApiKey(network),
    stellarNetwork: pollarNetwork(network),
    walletAdapters: loginWalletAdapters(flags, {
      stellar: [gatedFreighter(network)],
      solana: solanaWalletStandardAdapters(),
    }),
  });
  omitStellarBuiltins(client, flags.stellar);
  return client;
}
