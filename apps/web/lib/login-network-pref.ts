/**
 * Which Pollar key to mount, so the shopper can sign in on mainnet or
 * testnet. This is not a mode toggle and it is not shown as "modo real"
 * while there is no session. Mode still follows the session
 * (lib/app-mode.ts). The stored value only answers: which dashboard key
 * should Pollar start with, so a session can be opened or restored.
 */
import type { NetworkId } from './deployments.ts';

export const LOGIN_NETWORK_PREF_KEY = 'changuito:login-network';

export type ChooserKind = 'real' | 'test';

export function parseLoginNetworkPref(value: string | null | undefined): NetworkId | null {
  return value === 'testnet' || value === 'mainnet' ? value : null;
}

export function networkForChooser(kind: ChooserKind): NetworkId {
  return kind === 'real' ? 'mainnet' : 'testnet';
}

export function resolveMountNetwork(
  pref: NetworkId | null,
  enabled: { testnet: boolean; mainnet: boolean },
  fallback: NetworkId | null,
): NetworkId | null {
  if (pref && enabled[pref]) return pref;
  if (fallback && enabled[fallback]) return fallback;
  if (enabled.testnet) return 'testnet';
  if (enabled.mainnet) return 'mainnet';
  return null;
}

export function readLoginNetworkPref(storage: Pick<Storage, 'getItem'> | null | undefined): NetworkId | null {
  if (!storage) return null;
  try {
    return parseLoginNetworkPref(storage.getItem(LOGIN_NETWORK_PREF_KEY));
  } catch {
    return null;
  }
}

export function writeLoginNetworkPref(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  net: NetworkId,
): void {
  if (!storage) return;
  try {
    storage.setItem(LOGIN_NETWORK_PREF_KEY, net);
  } catch {
    /* private mode, quota, or a denied store: the mount still works for this visit */
  }
}
