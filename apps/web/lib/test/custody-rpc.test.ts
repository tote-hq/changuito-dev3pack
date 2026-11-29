import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { recentBlockhash, solLamports, usdcBaseUnits } from '../custody-rpc.ts';
import { base58Encode, USDC_MINT } from '../funding-link.ts';

const WALLET = '6NJTCPcw2t2LSiVoLjhK4yxWn3AHee9SA2kFpcuctPTc';
const RPC = 'https://rpc.test/custody';

function rpcFetch(body: unknown): { fetchImpl: typeof fetch; sent: () => { url: string; method: string } } {
  let url = '';
  let method = '';
  const fetchImpl: typeof fetch = async (input, init) => {
    url = String(input);
    const payload = JSON.parse(String(init?.body)) as { method?: string };
    method = payload.method ?? '';
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetchImpl, sent: () => ({ url, method }) };
}

describe('custody rpc', () => {
  it('posts to the url it was given and parses the sample', async () => {
    const usdc = rpcFetch({
      result: {
        value: [
          { account: { data: { parsed: { info: { tokenAmount: { amount: '1500000' } } } } } },
          { account: { data: { parsed: { info: { tokenAmount: { amount: '500000' } } } } } },
        ],
      },
    });
    assert.equal(await usdcBaseUnits(RPC, WALLET, USDC_MINT, usdc.fetchImpl), 2_000_000n);
    assert.equal(usdc.sent().url, RPC);
    assert.equal(usdc.sent().method, 'getTokenAccountsByOwner');

    const sol = rpcFetch({ result: { value: 42 } });
    assert.equal(await solLamports('https://rpc.test/sol', WALLET, sol.fetchImpl), 42);
    assert.equal(sol.sent().url, 'https://rpc.test/sol');
    assert.equal(sol.sent().method, 'getBalance');

    const hash = new Uint8Array(32).fill(9);
    const block = rpcFetch({ result: { value: { blockhash: base58Encode(hash) } } });
    const got = await recentBlockhash('https://rpc.test/hash', block.fetchImpl);
    assert.equal(Buffer.from(got).toString('hex'), Buffer.from(hash).toString('hex'));
    assert.equal(block.sent().url, 'https://rpc.test/hash');
    assert.equal(block.sent().method, 'getLatestBlockhash');
  });

  it('returns null when the fetch throws, not zero', async () => {
    const thrown: typeof fetch = async () => {
      throw new Error('network');
    };
    assert.equal(await usdcBaseUnits(RPC, WALLET, USDC_MINT, thrown), null);
    assert.equal(await solLamports(RPC, WALLET, thrown), null);
  });
});
