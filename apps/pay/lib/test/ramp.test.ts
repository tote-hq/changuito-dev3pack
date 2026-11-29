import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseQuote, rampFromEnv } from '../ramp.ts';

const WALLET = '57NLdwkHrqRrmydcVzWLQup4D5yRuC6W4MHqYeuYUgFi';
const TOKEN = 'sec_testnet_hidden';
const USER = 'ext-user-1';

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

function headerMap(headers: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers || typeof headers !== 'object' || headers instanceof Headers) return out;
  for (const [key, value] of Object.entries(headers)) out[key.toLowerCase()] = String(value);
  return out;
}

test('routes, wallet link, and quote run in that order with pollar headers', async () => {
  const calls: Call[] = [];
  const client = rampFromEnv({ NODE_ENV: 'test', SANDBOX_RAMP_TOKEN: TOKEN, POLLAR_EXTERNAL_USER_ID: USER }, async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method ?? 'GET',
      headers: headerMap(init?.headers),
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    if (String(url).endsWith('/ramps/quotes')) {
      return new Response(JSON.stringify({ amountOut: '1.25' }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
  assert.ok(client);
  const routes = await client.routes();
  const linked = await client.linkWallet(WALLET);
  const quote = await client.quote(12000);
  assert.deepEqual(routes, { ok: true });
  assert.deepEqual(linked, { ok: true });
  assert.deepEqual(quote, { ok: true, usdc: 1.25 });
  assert.equal(calls.length, 3);
  assert.equal(calls[0]?.method, 'GET');
  assert.equal(calls[0]?.url, 'https://server.api.pollar.xyz/v3/ramps/routes?direction=ONRAMP');
  assert.equal(calls[1]?.method, 'PUT');
  assert.equal(calls[1]?.url, 'https://server.api.pollar.xyz/v3/ramps/customers/wallets/SOLANA');
  assert.deepEqual(JSON.parse(calls[1]?.body ?? ''), { address: WALLET });
  assert.equal(calls[2]?.method, 'POST');
  assert.equal(calls[2]?.url, 'https://server.api.pollar.xyz/v3/ramps/quotes');
  assert.deepEqual(JSON.parse(calls[2]?.body ?? ''), {
    direction: 'ONRAMP',
    fiat: { currency: 'ARS', rail: 'BANK_TRANSFER', country: 'AR' },
    asset: {
      code: 'USDC',
      identifier: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
      chain: 'SOLANA',
    },
    amount: { value: '12000.00', denomination: 'in' },
  });
  for (const call of calls) {
    assert.equal(call.headers['x-pollar-api-key'], TOKEN);
    assert.equal(call.headers['x-pollar-external-user-id'], USER);
    assert.equal(call.headers.authorization, undefined);
    assert.equal(call.url.includes('/orders'), false);
    assert.equal(call.url.includes('sandbox-anchor'), false);
  }
});

test('parseQuote reads amountOut and rejects garbage', () => {
  assert.equal(parseQuote({ amountOut: 2 }), 2);
  assert.equal(parseQuote({ amountOut: '3.25' }), 3.25);
  assert.equal(parseQuote({ data: { amountOut: '4.5' } }), 4.5);
  assert.equal(parseQuote({ data: { amountOut: 1 } }), 1);
  assert.equal(parseQuote(null), null);
  assert.equal(parseQuote({ amountOut: 0 }), null);
  assert.equal(parseQuote({ amountOut: -2 }), null);
  assert.equal(parseQuote({ amountOut: 'nope' }), null);
  assert.equal(parseQuote({ data: { amountOut: '0' } }), null);
  assert.equal(parseQuote({ nope: true }), null);
});

test('a missing user id returns null and does not fetch', async () => {
  let called = 0;
  const fetchImpl = async () => {
    called += 1;
    return new Response('{}', { status: 200 });
  };
  assert.equal(rampFromEnv({ NODE_ENV: 'test', SANDBOX_RAMP_TOKEN: TOKEN }, fetchImpl), null);
  assert.equal(rampFromEnv({ NODE_ENV: 'test', SANDBOX_RAMP_TOKEN: TOKEN, POLLAR_EXTERNAL_USER_ID: '   ' }, fetchImpl), null);
  assert.equal(rampFromEnv({ NODE_ENV: 'test', POLLAR_EXTERNAL_USER_ID: USER }, fetchImpl), null);
  assert.equal(rampFromEnv({ NODE_ENV: 'test', SANDBOX_RAMP_TOKEN: '  ', POLLAR_EXTERNAL_USER_ID: USER }, fetchImpl), null);
  assert.equal(called, 0);
});
