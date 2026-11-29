import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { POST, __setDemoPaidForTests } from '../../app/api/demo-paid/route.ts';
import { CONCEPT, type Row } from '../funding.ts';
import { memoryStore } from '../store.ts';

const ID = '6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const WALLET = '6NJTCPcw2t2LSiVoLjhK4yxWn3AHee9SA2kFpcuctPTc';

function row(over: Partial<Row> = {}): Row {
  return {
    id: ID,
    wallet: WALLET,
    amount_ars: 2474,
    concept: CONCEPT,
    expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    ramp_order_id: null,
    ramp_link: null,
    quoted_usdc: 1.649333,
    status: 'quoted',
    ...over,
  };
}

afterEach(() => {
  __setDemoPaidForTests({ flag: null, store: null });
});

function post(id: string): Promise<Response> {
  return POST(
    new Request('https://pay.changuito.me/api/demo-paid', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
    }),
  );
}

test('flag off returns 404 and leaves the row unchanged', async () => {
  const store = memoryStore([row()]);
  __setDemoPaidForTests({ flag: async () => false, store: () => store });
  const res = await post(ID);
  assert.equal(res.status, 404);
  assert.equal((await store.get(ID))?.status, 'quoted');
});

test('flag on with a live row returns 200 and marks paid', async () => {
  const store = memoryStore([row()]);
  __setDemoPaidForTests({ flag: async () => true, store: () => store });
  const res = await post(ID);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, status: 'paid' });
  assert.equal((await store.get(ID))?.status, 'paid');
});

test('flag on with an expired row returns 409', async () => {
  const store = memoryStore([row({ expires_at: new Date(Date.now() - 1000).toISOString() })]);
  __setDemoPaidForTests({ flag: async () => true, store: () => store });
  const res = await post(ID);
  assert.equal(res.status, 409);
  assert.equal((await store.get(ID))?.status, 'quoted');
});

test('flag on with a ramp_order_id still becomes paid', async () => {
  const store = memoryStore([row({ ramp_order_id: 'sim-already', status: 'quoted' })]);
  __setDemoPaidForTests({ flag: async () => true, store: () => store });
  const res = await post(ID);
  assert.equal(res.status, 200);
  assert.equal((await store.get(ID))?.status, 'paid');
});
