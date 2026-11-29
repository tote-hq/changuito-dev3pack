import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  LOGIN_NETWORK_PREF_KEY,
  networkForChooser,
  parseLoginNetworkPref,
  readLoginNetworkPref,
  resolveMountNetwork,
  writeLoginNetworkPref,
} from '../login-network-pref.ts';

describe('networkForChooser', () => {
  it('maps Modo real to mainnet and Modo pruebas to testnet', () => {
    assert.equal(networkForChooser('real'), 'mainnet');
    assert.equal(networkForChooser('test'), 'testnet');
  });
});

describe('parseLoginNetworkPref', () => {
  it('accepts only the two network ids', () => {
    assert.equal(parseLoginNetworkPref('testnet'), 'testnet');
    assert.equal(parseLoginNetworkPref('mainnet'), 'mainnet');
    assert.equal(parseLoginNetworkPref('production'), null);
    assert.equal(parseLoginNetworkPref(''), null);
    assert.equal(parseLoginNetworkPref(null), null);
  });
});

describe('resolveMountNetwork', () => {
  const both = { testnet: true, mainnet: true };
  const onlyTest = { testnet: true, mainnet: false };
  const onlyMain = { testnet: false, mainnet: true };
  const none = { testnet: false, mainnet: false };

  it('uses a stored pref when that key exists', () => {
    assert.equal(resolveMountNetwork('mainnet', both, 'testnet'), 'mainnet');
    assert.equal(resolveMountNetwork('testnet', both, 'mainnet'), 'testnet');
  });

  it('ignores a pref whose key is missing and falls back', () => {
    assert.equal(resolveMountNetwork('mainnet', onlyTest, 'testnet'), 'testnet');
    assert.equal(resolveMountNetwork('testnet', onlyMain, 'mainnet'), 'mainnet');
  });

  it('returns null when no key can be mounted', () => {
    assert.equal(resolveMountNetwork('mainnet', none, 'testnet'), null);
    assert.equal(resolveMountNetwork(null, none, null), null);
  });
});

describe('read and write login network pref', () => {
  it('round-trips through a Storage-like map', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    writeLoginNetworkPref(storage, 'mainnet');
    assert.equal(store.get(LOGIN_NETWORK_PREF_KEY), 'mainnet');
    assert.equal(readLoginNetworkPref(storage), 'mainnet');
  });
});
