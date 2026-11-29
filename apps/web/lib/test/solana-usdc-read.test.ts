import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { USDC_MINT } from '../funding-link.ts';
import { appContentSecurityPolicy } from '../security-headers.ts';
import { readSolanaUsdc, readSolanaUsdcBase, SOLANA_RPC } from '../solana-usdc-read.ts';

const WALLET = '6NJTCPcw2t2LSiVoLjhK4yxWn3AHee9SA2kFpcuctPTc';
const none = { ga: '', meta: '', clarity: '', posthog: false };

function tokenRow(uiAmount: number) {
  return {
    account: {
      data: {
        parsed: {
          info: {
            tokenAmount: { uiAmount, uiAmountString: String(uiAmount), decimals: 6, amount: String(uiAmount * 1_000_000) },
          },
        },
      },
    },
  };
}

function rpcFetch(body: unknown): { fetchImpl: typeof fetch; sent: () => { url: string; init: RequestInit | undefined } } {
  let url = '';
  let init: RequestInit | undefined;
  const fetchImpl: typeof fetch = async (input, next) => {
    url = String(input);
    init = next;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return {
    fetchImpl,
    sent: () => ({ url, init }),
  };
}

describe('readSolanaUsdc', () => {
  it('posts getTokenAccountsByOwner to the public devnet RPC and returns uiAmount 20', async () => {
    const rpc = rpcFetch({
      jsonrpc: '2.0',
      id: 1,
      result: { value: [tokenRow(20)] },
    });
    assert.equal(await readSolanaUsdc(WALLET, rpc.fetchImpl), 20);
    const sent = rpc.sent();
    assert.equal(sent.url, 'https://api.devnet.solana.com');
    assert.equal(sent.url, SOLANA_RPC);
    assert.equal(sent.init?.method, 'POST');
    const payload = JSON.parse(String(sent.init?.body)) as {
      method: string;
      params: [string, { mint: string }, { encoding: string }];
    };
    assert.equal(payload.method, 'getTokenAccountsByOwner');
    assert.deepEqual(payload.params, [WALLET, { mint: USDC_MINT }, { encoding: 'jsonParsed' }]);
    assert.equal(USDC_MINT, '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
    assert.match(appContentSecurityPolicy('production', none), /https:\/\/api\.devnet\.solana\.com/);
  });

  it('treats an empty account list as zero', async () => {
    const rpc = rpcFetch({ jsonrpc: '2.0', id: 1, result: { value: [] } });
    assert.equal(await readSolanaUsdc(WALLET, rpc.fetchImpl), 0);
  });

  it('sums base units across token accounts and keeps the same display number', async () => {
    const rpc = rpcFetch({
      jsonrpc: '2.0',
      id: 1,
      result: { value: [tokenRow(20), tokenRow(1)] },
    });
    assert.equal(await readSolanaUsdcBase(WALLET, rpc.fetchImpl), 21_000_000n);
    assert.equal(await readSolanaUsdc(WALLET, rpc.fetchImpl), 21);
  });

  it('returns null from the base read when the request throws', async () => {
    const thrown: typeof fetch = async () => {
      throw new Error('network');
    };
    assert.equal(await readSolanaUsdcBase(WALLET, thrown), null);
    assert.equal(await readSolanaUsdc(WALLET, thrown), null);
  });

  it('treats an RPC error body as unknown', async () => {
    const rpc = rpcFetch({ jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'Invalid param' } });
    assert.equal(await readSolanaUsdc(WALLET, rpc.fetchImpl), null);
    const thrown: typeof fetch = async () => {
      throw new Error('network');
    };
    assert.equal(await readSolanaUsdc(WALLET, thrown), null);
  });

  it('keeps the header and the funding poll off the Worker balance route', () => {
    const root = join(import.meta.dirname, '../../components');
    const widget = readFileSync(join(root, 'WalletWidget.tsx'), 'utf8');
    const funding = readFileSync(join(root, 'FundingLink.tsx'), 'utf8');
    assert.match(widget, /readSolanaUsdc\(/);
    assert.match(widget, /chrome\.kind === 'solana' \? chrome\.address : null/);
    assert.match(funding, /readSolanaUsdc\(/);
    assert.doesNotMatch(widget, /\/api\/solana-balance/);
    assert.doesNotMatch(funding, /\/api\/solana-balance/);
    const route = readFileSync(join(import.meta.dirname, '../../app/api/solana-balance/route.ts'), 'utf8');
    assert.match(route, /getTokenAccountsByOwner/);
  });
});
