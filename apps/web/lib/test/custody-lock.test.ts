import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { lockAndSignCustody } from '../custody-lock.ts';
import { base58Encode } from '../funding-link.ts';
import { __resetSolanaRpc, __setSolanaRpcDeps } from '../solana-rpc-client.ts';

const WALLET = '6NJTCPcw2t2LSiVoLjhK4yxWn3AHee9SA2kFpcuctPTc';
const HASH = base58Encode(new Uint8Array(32).fill(9));

beforeEach(() => {
  __resetSolanaRpc();
});

function rpc(blockhash429s: number): typeof fetch {
  let blockhashTries = 0;
  const fetchImpl: typeof fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body)) as { method?: string };
    if (payload.method === 'getTokenAccountsByOwner' || payload.method === 'getBalance') {
      return new Response('', { status: 429, headers: { 'retry-after': '10' } });
    }
    if (payload.method === 'getLatestBlockhash') {
      blockhashTries += 1;
      if (blockhashTries <= blockhash429s) {
        return new Response('', { status: 429, headers: { 'retry-after': '10' } });
      }
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: 1, result: { value: { blockhash: HASH } } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    throw new Error(`unexpected rpc ${payload.method ?? ''}`);
  };
  return fetchImpl;
}

describe('lockAndSignCustody', () => {
  it('signs once after balances 429 and the blockhash recovers', async () => {
    let signs = 0;
    __setSolanaRpcDeps({
      fetch: rpc(1),
      now: () => 0,
      sleep: async () => {},
      visibility: () => 'visible',
    });

    const result = await lockAndSignCustody({
      buyer: WALLET,
      prepare: async () => ({ kind: 'transaction', transaction: 'dHh4' }),
      sign: async () => {
        signs += 1;
        return 'signed';
      },
    });

    assert.equal(result.ok, true);
    if (result.ok && 'signed' in result) assert.equal(result.signed, 'signed');
    assert.equal(signs, 1);
  });

  it('does not sign when every blockhash attempt is 429', async () => {
    let signs = 0;
    __setSolanaRpcDeps({
      fetch: rpc(20),
      now: () => 0,
      sleep: async () => {},
      visibility: () => 'visible',
    });

    const result = await lockAndSignCustody({
      buyer: WALLET,
      prepare: async () => ({ kind: 'transaction', transaction: 'dHh4' }),
      sign: async () => {
        signs += 1;
        return 'signed';
      },
    });

    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, 'rate_limited');
    assert.equal(signs, 0);
  });
});
