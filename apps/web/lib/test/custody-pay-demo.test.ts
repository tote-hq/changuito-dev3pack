import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';

import { Keypair } from '@stellar/stellar-sdk';

import { checkoutStore } from '../checkout/store.ts';
import { __setConfigForTests } from '../config.ts';
import { bytesToHex, orderIdForCart } from '../custody.ts';
import { mintUserToken, USER_COOKIE } from '../login-gate.ts';

const env = process.env as Record<string, string | undefined>;
env.NODE_ENV = 'test';
env.CHG_SESSION_SECRET = 'session-test-secret';
delete env.DATABASE_URL;

const BUYER = Keypair.random().publicKey();
const CART_PAID = 'coto-11111111-1111-4111-8111-111111111111';
const CART_MISS = 'coto-22222222-2222-4222-8222-222222222222';

afterEach(() => {
  __setConfigForTests(null);
});

describe('POST /api/custody/pay in demo_checkout', () => {
  it('marks the order paid without a prior lock record', async () => {
    __setConfigForTests({ demo_checkout: true });
    const { POST } = await import('../../app/api/custody/pay/route.ts');
    const cookie = `${USER_COOKIE}=${encodeURIComponent(await mintUserToken(BUYER, 'session-test-secret'))}`;
    const res = await POST(
      new Request('https://sol.changuito.me/api/custody/pay', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          cartId: CART_PAID,
          fulfillment: 'pickup',
          postal: '1951',
          city: 'La Plata',
        }),
      }),
    );
    const body = (await res.json()) as { ok?: boolean; paid?: boolean; error?: string };
    assert.equal(res.status, 200);
    assert.equal(body.error, undefined);
    assert.equal(body.ok, true);
    assert.equal(body.paid, true);
    const rec = await checkoutStore().get(bytesToHex(orderIdForCart(CART_PAID)));
    assert.equal(rec?.outcome, 'settled');
    assert.equal(rec?.jobId, 'demo-coto-simulated');
  });

  it('still 404s not_found when the flag is off and there is no lock', async () => {
    __setConfigForTests({ demo_checkout: false });
    const { POST } = await import('../../app/api/custody/pay/route.ts');
    const cookie = `${USER_COOKIE}=${encodeURIComponent(await mintUserToken(BUYER, 'session-test-secret'))}`;
    const res = await POST(
      new Request('https://sol.changuito.me/api/custody/pay', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ cartId: CART_MISS, fulfillment: 'pickup', postal: '1951', city: 'La Plata' }),
      }),
    );
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error, 'not_found');
  });

  it('the modal shows Paid and closes on paid', () => {
    const source = readFileSync(new URL('../../components/CotoRealModal.tsx', import.meta.url), 'utf8');
    assert.match(source, /paid: 'Paid'/);
    assert.match(source, /body\.paid/);
    assert.match(source, /setNote\(copy\.paid\)/);
    assert.match(source, /onClose\(\)/);
  });
});
