import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { applySolanaBindings, readRpcUrl, rpcUrl } from '../rpc-url.ts';
import { DEPLOYMENTS } from '../deployments.ts';

const GATEWAY = 'https://soroban-rpc.testnet.stellar.gateway.fm';

describe('rpcUrl', () => {
  it('uses the recorded URL when the variable is unset', () => {
    assert.equal(rpcUrl('testnet', {}), DEPLOYMENTS.testnet.rpcUrl);
    assert.equal(rpcUrl('mainnet', {}), DEPLOYMENTS.mainnet.rpcUrl);
    assert.equal(DEPLOYMENTS.testnet.rpcUrl, GATEWAY);
  });

  it('lets a runtime https URL replace the recorded one', () => {
    const env = { STELLAR_RPC_URL: ' https://rpc.example.test/soroban/ ' };
    assert.equal(rpcUrl('testnet', env), 'https://rpc.example.test/soroban');
    assert.equal(rpcUrl('mainnet', { STELLAR_RPC_URL_MAINNET: 'https://main.example/' }), 'https://main.example');
  });

  it('ignores a URL that is not plain https', () => {
    assert.equal(readRpcUrl('http://rpc.example'), null);
    assert.equal(readRpcUrl('https://user:pw@rpc.example'), null);
    assert.equal(readRpcUrl('https://rpc.example/soroban?x=1'), null);
    assert.equal(readRpcUrl('not a url'), null);
    assert.equal(rpcUrl('testnet', { STELLAR_RPC_URL: 'http://rpc.example' }), DEPLOYMENTS.testnet.rpcUrl);
  });
});

describe('applySolanaBindings', () => {
  it('copies SOLANA_RPC_URL and the other string bindings onto the env', () => {
    const env: { [key: string]: string | undefined } = {};
    applySolanaBindings(
      {
        SOLANA_RPC_URL: ' https://api.devnet.solana.com ',
        SOLANA_ESCROW_ID: ' prog ',
        USDC_ARS_RATE: ' 1450 ',
        SOLANA_RESOLVER_SECRET: ' resolver-key ',
      },
      env,
    );
    assert.equal(env.SOLANA_RPC_URL, 'https://api.devnet.solana.com');
    assert.equal(env.SOLANA_ESCROW_ID, 'prog');
    assert.equal(env.USDC_ARS_RATE, '1450');
    assert.equal(env.SOLANA_RESOLVER_SECRET, 'resolver-key');
  });

  it('leaves missing or blank names alone and ignores non-string values', () => {
    const env: { [key: string]: string | undefined } = {
      SOLANA_RPC_URL: 'https://already.set',
      SOLANA_ESCROW_ID: 'kept',
    };
    applySolanaBindings(
      { SOLANA_RPC_URL: '  ', SOLANA_ESCROW_ID: 12, USDC_ARS_RATE: null, SOLANA_RESOLVER_SECRET: { secret: true } },
      env,
    );
    assert.equal(env.SOLANA_RPC_URL, 'https://already.set');
    assert.equal(env.SOLANA_ESCROW_ID, 'kept');
    assert.equal(env.USDC_ARS_RATE, undefined);
    assert.equal(env.SOLANA_RESOLVER_SECRET, undefined);
    applySolanaBindings(null, env);
    assert.equal(env.SOLANA_RPC_URL, 'https://already.set');
  });
});
