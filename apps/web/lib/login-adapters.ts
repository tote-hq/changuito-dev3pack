/**
 * Which wallets the login modal is allowed to offer, from the config-table
 * chain flags. Pollar's own enabled chains are a second filter inside the
 * modal; this list is the one Changuito controls.
 *
 * `@pollar/core` always seeds Freighter and Albedo, then adds
 * `walletAdapters` on top. Passing an empty stellar list does not remove
 * those two. `omitStellarBuiltins` does, and only when `stellar_enabled`
 * is off — a stellar deployment keeps the gated Freighter plus Albedo.
 */
import { WalletType, type WalletAdapter } from '@pollar/core';

import type { ChainFlags } from './custody.ts';

export function loginWalletAdapters(flags: ChainFlags, parts: {
  stellar: readonly WalletAdapter[];
  solana: readonly WalletAdapter[];
}): WalletAdapter[] {
  const adapters: WalletAdapter[] = [];
  if (flags.stellar) adapters.push(...parts.stellar);
  if (flags.solana) adapters.push(...parts.solana);
  return adapters;
}

type ListedAdapter = { id: string };

type LoginClient = {
  listWalletAdapters: () => ListedAdapter[];
};

/**
 * Drop the auto-registered Stellar builtins. No-op when stellar is on.
 *
 * The map is a TypeScript `private` field, so it is a normal property at
 * runtime. If a future SDK renames it, the list the modal reads is filtered
 * instead — same ids, so the buttons still stay off.
 */
export function omitStellarBuiltins(client: LoginClient, stellarEnabled: boolean): void {
  if (stellarEnabled) return;
  const hosted = client as LoginClient & { _walletAdapters?: { delete(id: string): void } };
  const registered = hosted._walletAdapters;
  if (registered) {
    registered.delete(WalletType.FREIGHTER);
    registered.delete(WalletType.ALBEDO);
    return;
  }
  const original = client.listWalletAdapters.bind(client);
  client.listWalletAdapters = () =>
    original().filter((adapter) => adapter.id !== WalletType.FREIGHTER && adapter.id !== WalletType.ALBEDO);
}
