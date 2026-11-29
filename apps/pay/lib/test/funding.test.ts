import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONCEPT, fallbackUsdc, openFunding, statusCopy, UNAVAILABLE_COPY, type Row } from '../funding.ts';
import { rampFromEnv, type Ramp } from '../ramp.ts';

const WALLET = '57NLdwkHrqRrmydcVzWLQup4D5yRuC6W4MHqYeuYUgFi';
const TOKEN = 'sec_testnet_hidden';
const USER = 'ext-user-should-stay-hidden';

function row(over: Partial<Row> = {}): Row {
  return {
    id: '6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b',
    wallet: WALLET,
    amount_ars: 12000,
    concept: CONCEPT,
    expires_at: '2026-11-28T12:15:00.000Z',
    ramp_order_id: null,
    ramp_link: null,
    quoted_usdc: null,
    status: 'open',
    ...over,
  };
}

function ramp(over: Partial<Ramp> = {}): Ramp {
  return {
    async routes() {
      return { ok: true };
    },
    async linkWallet() {
      return { ok: true };
    },
    async quote() {
      return { ok: true, usdc: 2 };
    },
    ...over,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

const now = new Date('2026-11-28T12:00:00.000Z');
const env: NodeJS.ProcessEnv = { NODE_ENV: 'test', SANDBOX_RAMP_TOKEN: TOKEN, POLLAR_EXTERNAL_USER_ID: USER };

test('the ticket concept is the agreed Spanish line', () => {
  assert.equal(CONCEPT, 'compra de supermercado para un amigo');
});

test('a different wallet is refused and the ramp is not called', async () => {
  let calls = 0;
  const client = ramp({
    async routes() {
      calls += 1;
      return { ok: true };
    },
  });
  const opened = await openFunding(row(), 'other-wallet', now, client);
  assert.deepEqual(opened, { view: { kind: 'mismatch' }, patch: null });
  assert.equal(calls, 0);
});

test('an expired link with no ticket does not quote', async () => {
  let calls = 0;
  const client = ramp({
    async quote() {
      calls += 1;
      return { ok: true, usdc: 1 };
    },
  });
  const opened = await openFunding(row(), WALLET, new Date('2026-11-28T12:16:00.000Z'), client);
  assert.equal(opened.view.kind, 'expired');
  assert.equal(calls, 0);
});

test('a successful quote patches a simulated ticket', async () => {
  const urls: string[] = [];
  const client = rampFromEnv(env, async (url) => {
    urls.push(String(url));
    if (String(url).endsWith('/ramps/quotes')) return jsonResponse(200, { amountOut: 2 });
    return jsonResponse(200, {});
  });
  assert.ok(client);
  const opened = await openFunding(row(), WALLET, now, client);
  assert.deepEqual(urls, [
    'https://server.api.pollar.xyz/v3/ramps/routes?direction=ONRAMP',
    'https://server.api.pollar.xyz/v3/ramps/customers/wallets/SOLANA',
    'https://server.api.pollar.xyz/v3/ramps/quotes',
  ]);
  assert.equal(opened.view.kind, 'pay');
  assert.deepEqual(opened.patch, {
    ramp_order_id: `sim-${row().id}`,
    ramp_link: null,
    quoted_usdc: 2,
    status: 'quoted',
  });
});

test('a quote of 5.01 is over_limit and writes no ticket', async () => {
  const client = rampFromEnv(env, async (url) => {
    if (String(url).endsWith('/ramps/quotes')) return jsonResponse(200, { amountOut: '5.01' });
    return jsonResponse(200, {});
  });
  assert.ok(client);
  const opened = await openFunding(row(), WALLET, now, client);
  assert.equal(opened.view.kind, 'over_limit');
  assert.equal(opened.patch, null);
});

test('a quote that returns 500 falls back and the log does not leak secrets', async () => {
  const warnings: unknown[][] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args);
  };
  try {
    const client = rampFromEnv(env, async (url) => {
      if (String(url).endsWith('/ramps/quotes')) return jsonResponse(500, { error: { code: 'upstream' } });
      return jsonResponse(200, {});
    });
    assert.ok(client);
    const amount = 1500;
    const opened = await openFunding(row({ amount_ars: amount }), WALLET, now, client);
    assert.equal(opened.view.kind, 'pay');
    if (opened.view.kind === 'pay') assert.equal(opened.view.quotedUsdc, fallbackUsdc(amount));
    assert.equal(opened.patch?.status, 'quoted');
    const flat = JSON.stringify(warnings);
    assert.match(flat, /pay\.quote_fallback reason=ramp_error:500:upstream/);
    assert.equal(flat.includes(TOKEN), false);
    assert.equal(flat.includes(WALLET), false);
    assert.equal(flat.includes(USER), false);
    assert.equal(UNAVAILABLE_COPY, 'The payment service is unavailable. Nothing was charged.');
  } finally {
    console.warn = original;
  }
});

test('an existing ticket makes no fetch', async () => {
  let called = 0;
  const client = rampFromEnv(env, async () => {
    called += 1;
    return jsonResponse(500, { error: { code: 'upstream' } });
  });
  assert.ok(client);
  const opened = await openFunding(
    row({ ramp_order_id: `sim-${row().id}`, quoted_usdc: 2, status: 'quoted' }),
    WALLET,
    now,
    client,
  );
  assert.equal(opened.patch, null);
  assert.equal(opened.view.kind, 'pay');
  if (opened.view.kind === 'pay') assert.equal(opened.view.quotedUsdc, 2);
  assert.equal(called, 0);
});

test('too_large and no_liquidity do not write a ticket', async () => {
  for (const reason of ['too_large', 'no_liquidity'] as const) {
    const client = ramp({
      async quote() {
        return { ok: false, reason };
      },
    });
    const opened = await openFunding(row(), WALLET, now, client);
    assert.equal(opened.view.kind, 'over_limit');
    assert.equal(opened.patch, null);
  }
});

test('a cart below the minimum says so and writes no ticket', async () => {
  const client = ramp({
    async quote() {
      return { ok: false, reason: 'too_small' };
    },
  });
  const opened = await openFunding(row(), WALLET, now, client);
  assert.deepEqual(opened, { view: { kind: 'under_minimum' }, patch: null });
});

test('a quote error falls back to the demo rate and never calls an order', async () => {
  const calls: string[] = [];
  const client: Ramp = {
    async routes() {
      calls.push('routes');
      return { ok: true };
    },
    async linkWallet() {
      calls.push('linkWallet');
      return { ok: true };
    },
    async quote() {
      calls.push('quote');
      return { ok: false, reason: 'ramp_error:500:INTERNAL_SERVER_ERROR' };
    },
  };
  assert.equal('order' in client, false);
  const amount = 3000;
  const opened = await openFunding(row({ amount_ars: amount }), WALLET, now, client);
  assert.equal(opened.view.kind, 'pay');
  if (opened.view.kind === 'pay') assert.equal(opened.view.quotedUsdc, fallbackUsdc(amount));
  assert.equal(opened.patch?.status, 'quoted');
  assert.equal(opened.patch?.ramp_order_id, `sim-${row().id}`);
  assert.deepEqual(calls, ['routes', 'linkWallet', 'quote']);
});

test('a missing ramp still opens the simulated ticket', async () => {
  const amount = 3000;
  const opened = await openFunding(row({ amount_ars: amount }), WALLET, now, null);
  assert.equal(opened.view.kind, 'pay');
  if (opened.view.kind === 'pay') assert.equal(opened.view.quotedUsdc, fallbackUsdc(amount));
  assert.equal(opened.patch?.status, 'quoted');
  assert.equal(opened.patch?.ramp_link, null);
});

test('paid copy tells the payer they can close the page', () => {
  assert.equal(statusCopy('paid'), '¡Listo! Ya podés cerrar esta página y volver a Changuito.');
  assert.match(statusCopy('quoted'), /transferencia/);
});
