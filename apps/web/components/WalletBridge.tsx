'use client';

import { usePollar } from '@pollar/react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { openThroughChannels } from '../lib/channels-open.ts';
import { sameChainWallets, sessionAddresses, type ChainWallet } from '../lib/solana-session.ts';
import { canSignSolanaFrom, signSiwsMessage, signSolanaTransactionWith, type SolanaSignClient } from '../lib/wallet-signers.ts';
import { useWalletSigner } from '../lib/use-wallet-signer.ts';
import { useWalletSigners } from '../lib/use-wallet-signers.ts';
import { WalletContext, type WalletState } from '../lib/use-wallet.ts';
import { useNetwork } from './NetworkProvider';

/**
 * The one wallet the copied shopper talks to. Pollar and Freighter stay
 * behind it: `useWallet()` is the surface, and opening an order is the
 * escrow call the buyer signs, the same one PaymentModal already uses.
 */
export function WalletBridge({ children }: { children: React.ReactNode }) {
  const { wallet, isAuthenticated, openLoginModal, logout, configStatus, getClient } = usePollar();
  const sign = useWalletSigner();
  const { signAuthEntry, walletKind } = useWalletSigners();
  const { network } = useNetwork();
  // Pollar's `isAuthenticated` is the Stellar slot. After SIWS that slot is
  // empty and the pubkey lives on `getWallets()`. Read it on mount (a restored
  // session) and again whenever auth changes, because the context memo does
  // not refresh while the Stellar address stays null.
  const [listed, setListed] = useState<ChainWallet[]>(() => {
    try {
      return getClient().getWallets();
    } catch {
      return [];
    }
  });
  useEffect(() => {
    const client = getClient();
    const read = () => {
      try {
        const next = client.getWallets();
        setListed((prev) => (sameChainWallets(prev, next) ? prev : next));
      } catch {
        setListed([]);
      }
    };
    read();
    return client.onAuthStateChange(() => {
      read();
    });
  }, [getClient]);
  const session = sessionAddresses({
    walletAddress: isAuthenticated ? (wallet?.address ?? null) : null,
    wallets: listed,
  });
  const address = session.address;
  const solanaAddress = session.solanaAddress;

  const openEscrow = useCallback(async (order: {
    orderId: string;
    amount: string;
    basketHash: string;
    timeoutSecs: number;
  }) => {
    if (!address) throw new Error('wallet unavailable');
    const res = await fetch(`/api/contracts?network=${network}`, { cache: 'no-store' });
    const json = await res.json().catch(() => null) as { escrowId?: string; error?: string } | null;
    if (!res.ok || typeof json?.escrowId !== 'string') {
      throw new Error(json?.error ?? 'contracts failed');
    }
    // The buyer signs an auth entry. Channels pays the fee and is the source.
    return openThroughChannels({
      network,
      contractId: json.escrowId,
      method: 'open',
      orderId: order.orderId,
      amount: order.amount,
      basketHash: order.basketHash,
      timeoutSecs: order.timeoutSecs,
      signAuthEntry,
      walletKind: walletKind(),
    });
  }, [address, network, signAuthEntry, walletKind]);

  const signSolanaTransaction = useCallback(async (transactionBase64: string) => {
    return signSolanaTransactionWith(getClient() as SolanaSignClient, transactionBase64);
  }, [getClient]);

  let canSignSolana = false;
  if (solanaAddress || isAuthenticated) {
    try {
      canSignSolana = canSignSolanaFrom(getClient() as SolanaSignClient);
    } catch {
      canSignSolana = false;
    }
  }

  const signSiws = useCallback(async (message: string) => {
    return signSiwsMessage(getClient() as SolanaSignClient, message);
  }, [getClient]);

  const value = useMemo<WalletState>(() => ({
    enabled: true,
    ready: configStatus === 'ready' || configStatus === 'error' || isAuthenticated || Boolean(solanaAddress),
    authenticated: Boolean(address || solanaAddress),
    androidChoices: false,
    kind: 'off',
    address,
    solanaAddress,
    email: null,
    login: () => { openLoginModal(); },
    loginMobile: async () => {},
    logout: async () => { await logout(); },
    accessToken: sign,
    signTransaction: async () => { throw new Error('wallet unavailable'); },
    openEscrow,
    canSignSolana,
    signSolanaTransaction,
    signSiws,
  }), [address, canSignSolana, configStatus, isAuthenticated, logout, openEscrow, openLoginModal, sign, signSiws, signSolanaTransaction, solanaAddress]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}
