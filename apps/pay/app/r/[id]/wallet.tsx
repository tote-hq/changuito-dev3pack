'use client';

import { PollarClient } from '@pollar/core';
import { PollarProvider } from '@pollar/react';
import '@pollar/react/styles.css';
import { solanaWalletStandardAdapters } from '@pollar/solana-wallet-standard-adapter';
import { useState } from 'react';

/**
 * Pollar around the ticket only. The client is built once in `useState`
 * because PollarProvider locks the first client it sees, the same way
 * `apps/web/components/WalletProvider.tsx` does. The key is the publishable
 * variable `apps/web/lib/pollar.ts` reads. A session on changuito.me does
 * not carry over to this origin.
 */
export function PayWallet({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => createPayClient());
  return <PollarProvider client={client}>{children}</PollarProvider>;
}

function createPayClient(): PollarClient {
  return new PollarClient({
    apiKey: process.env.NEXT_PUBLIC_POLLAR_API_KEY ?? '',
    stellarNetwork: 'testnet',
    walletAdapters: solanaWalletStandardAdapters(),
  });
}
