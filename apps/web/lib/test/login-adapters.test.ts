import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PollarClient, WalletType, type WalletAdapter } from '@pollar/core';
import { solanaWalletStandardAdapters } from '@pollar/solana-wallet-standard-adapter';

import { loginWalletAdapters, omitStellarBuiltins } from '../login-adapters.ts';

function adapter(type: string, label: string): WalletAdapter {
  return {
    type,
    meta: { label },
    chain: type.startsWith('solana:') ? 'SOLANA' : 'STELLAR',
    isAvailable: async () => true,
    connect: async () => ({ address: 'test-address' }),
    disconnect: async () => {},
    getPublicKey: async () => 'test-public-key',
  };
}

const freighter = adapter(WalletType.FREIGHTER, 'Freighter');
const phantom = adapter('solana:Phantom', 'Phantom');

describe('solanaWalletStandardAdapters', () => {
  it('returns no wallets when there is no window', () => {
    assert.equal(typeof globalThis.window, 'undefined');
    assert.deepEqual(solanaWalletStandardAdapters(), []);
  });
});

describe('loginWalletAdapters', () => {
  it('offers only Solana wallets when stellar is off', () => {
    const listed = loginWalletAdapters(
      { solana: true, stellar: false },
      { stellar: [freighter], solana: [phantom] },
    );
    assert.deepEqual(listed.map((item) => item.type), ['solana:Phantom']);
  });

  it('offers only the Stellar adapter when solana is off', () => {
    const listed = loginWalletAdapters(
      { solana: false, stellar: true },
      { stellar: [freighter], solana: [phantom] },
    );
    assert.deepEqual(listed.map((item) => item.type), [WalletType.FREIGHTER]);
  });

  it('offers both lists when both flags are on', () => {
    const listed = loginWalletAdapters(
      { solana: true, stellar: true },
      { stellar: [freighter], solana: [phantom] },
    );
    assert.deepEqual(listed.map((item) => item.type), [WalletType.FREIGHTER, 'solana:Phantom']);
  });

  it('offers neither wallet list when both flags are off', () => {
    const listed = loginWalletAdapters(
      { solana: false, stellar: false },
      { stellar: [freighter], solana: [phantom] },
    );
    assert.deepEqual(listed, []);
  });
});

describe('omitStellarBuiltins', () => {
  it('removes the Freighter and Albedo that core registers on its own', () => {
    const client = new PollarClient({
      apiKey: 'pub_testnet_test',
      walletAdapters: [phantom],
    });
    omitStellarBuiltins(client, false);
    assert.deepEqual(
      client.listWalletAdapters().map((item) => item.id),
      ['solana:Phantom'],
    );
  });

  it('leaves Freighter and Albedo in place when stellar is on', () => {
    const client = new PollarClient({
      apiKey: 'pub_testnet_test',
      walletAdapters: [phantom],
    });
    omitStellarBuiltins(client, true);
    const ids = client.listWalletAdapters().map((item) => item.id);
    assert.ok(ids.includes(WalletType.FREIGHTER));
    assert.ok(ids.includes(WalletType.ALBEDO));
    assert.ok(ids.includes('solana:Phantom'));
  });

  it('filters the modal list when the private registry is not there', () => {
    const listed = [
      { id: WalletType.FREIGHTER },
      { id: WalletType.ALBEDO },
      { id: 'solana:Phantom' },
    ];
    const client = { listWalletAdapters: () => listed };
    omitStellarBuiltins(client, false);
    assert.deepEqual(
      client.listWalletAdapters().map((item) => item.id),
      ['solana:Phantom'],
    );
  });
});
