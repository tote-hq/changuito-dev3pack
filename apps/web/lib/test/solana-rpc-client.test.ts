import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { __resetSolanaRpc, __setSolanaRpcDeps, solanaRpc } from '../solana-rpc-client.ts';

const W = '6NJTCPcw2t2LSiVoLjhK4yxWn3AHee9SA2kFpcuctPTc';

function jsonResult(result: unknown): Response {
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  __resetSolanaRpc();
});

describe('solanaRpc', () => {
  it('dedupes identical in-flight calls and fetches again for different params', async () => {
    let fetches = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    __setSolanaRpcDeps({
      fetch: async () => {
        fetches += 1;
        await gate;
        return jsonResult({ value: 7 });
      },
      now: () => 0,
      sleep: async () => {},
      visibility: () => 'visible',
    });

    const first = solanaRpc('getBalance', [W]);
    const second = solanaRpc('getBalance', [W]);
    const third = solanaRpc('getBalance', ['other-wallet']);
    release();
    const [a, b, c] = await Promise.all([first, second, third]);

    assert.equal(fetches, 2);
    assert.equal(a, b);
    assert.deepEqual(a, { value: 7 });
    assert.deepEqual(c, { value: 7 });
  });

  it('honors Retry-After on a fresh call and serves a non-fresh read from cooldown without a fetch', async () => {
    let fetches = 0;
    const sleeps: number[] = [];
    __setSolanaRpcDeps({
      fetch: async () => {
        fetches += 1;
        if (fetches === 1) {
          return new Response('', { status: 429, headers: { 'retry-after': '10' } });
        }
        return jsonResult({ value: 3 });
      },
      now: () => 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      visibility: () => 'visible',
    });

    const value = await solanaRpc('getBalance', [W], { fresh: true, retries: 2 });
    assert.deepEqual(value, { value: 3 });
    assert.equal(fetches, 2);
    assert.ok(sleeps.some((ms) => ms >= 10_000));

    const during = await solanaRpc('getBalance', [W]);
    assert.equal(fetches, 2);
    assert.deepEqual(during, { value: 3 });
  });

  it('skips the network for a hidden tab and returns the cache or null', async () => {
    let fetches = 0;
    let visibility = 'hidden';
    __setSolanaRpcDeps({
      fetch: async () => {
        fetches += 1;
        return jsonResult({ value: 4 });
      },
      now: () => 1_000,
      sleep: async () => {},
      visibility: () => visibility,
    });

    assert.equal(await solanaRpc('getBalance', [W]), null);
    assert.equal(fetches, 0);

    visibility = 'visible';
    assert.deepEqual(await solanaRpc('getBalance', [W]), { value: 4 });
    assert.equal(fetches, 1);

    visibility = 'hidden';
    assert.deepEqual(await solanaRpc('getBalance', [W]), { value: 4 });
    assert.equal(fetches, 1);
  });
});
