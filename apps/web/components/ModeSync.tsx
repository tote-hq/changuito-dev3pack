'use client';

import { usePollar } from '@pollar/react';
import { useEffect, useRef } from 'react';

import { modeForSession, sessionNetwork } from '../lib/app-mode.ts';
import { DEFAULT_NETWORK } from '../lib/deployments.ts';
import { NETWORK_MISMATCH } from '../lib/mode-copy.ts';
import { useNetwork } from './NetworkProvider';

/**
 * Tells the app which mode and network it is on, by watching who is signed in.
 *
 * Renders nothing. It exists because the two facts live on opposite sides of
 * the Pollar provider: `isAuthenticated` is only readable *inside* it, and the
 * network is held *above* it — Pollar needs a chain to mount with, so it
 * cannot be the thing that decides the chain. This component is mounted
 * inside and writes upward, which is the only direction available.
 *
 * On login it also checks the network Pollar returns for the application
 * (`appConfig.application.network`, from `/applications/config`) against
 * the mounted login network. Comparing `usePollar().network` would be a
 * no-op: that value is the client config we passed in. A mismatch means
 * the key and the Pollar app disagree — log out and surface the error
 * rather than let the shopper spend on the wrong chain.
 */
export function ModeSync({
  loginNetwork,
  onMismatch,
}: {
  loginNetwork: 'testnet' | 'mainnet';
  onMismatch?: (message: string) => void;
}) {
  const { isAuthenticated, appConfig, configStatus, logout } = usePollar();
  const { setNetwork, setMode } = useNetwork();
  const mismatch = useRef(false);

  useEffect(() => {
    const mode = modeForSession(isAuthenticated);
    setMode(mode);
    setNetwork(sessionNetwork(isAuthenticated, loginNetwork, DEFAULT_NETWORK));
  }, [isAuthenticated, loginNetwork, setNetwork, setMode]);

  useEffect(() => {
    if (!isAuthenticated || !loginNetwork || configStatus !== 'ready') {
      mismatch.current = false;
      return;
    }
    // The network Pollar's server says this key belongs to — not the client
    // config we built the provider with.
    const sessionNet = appConfig.application.network;
    if (sessionNet && sessionNet !== loginNetwork) {
      if (mismatch.current) return;
      mismatch.current = true;
      onMismatch?.(NETWORK_MISMATCH.session);
      logout();
    }
  }, [isAuthenticated, appConfig, configStatus, loginNetwork, logout, onMismatch]);

  return null;
}
