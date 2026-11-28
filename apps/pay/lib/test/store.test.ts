import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import type { Patch } from '../funding.ts';
import { __setPostgresFactoryForTests, dbStore, runInStoreRequest } from '../store.ts';

const patch: Patch = {
  ramp_order_id: 'ord_1',
  ramp_link: 'https://sandbox.example/pay',
  quoted_usdc: 2,
  status: 'awaiting_transfer',
};

const prevUrl = process.env.DATABASE_URL;

afterEach(() => {
  __setPostgresFactoryForTests();
  if (prevUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = prevUrl;
});

function useFactory(): { opens: () => number } {
  let opens = 0;
  __setPostgresFactoryForTests(() => {
    opens += 1;
    return (() => Promise.resolve([])) as never;
  });
  return { opens: () => opens };
}

test('one request opens one client for get then save', async () => {
  process.env.DATABASE_URL = 'postgres://pay-request';
  const clients = useFactory();
  const store = dbStore();
  await runInStoreRequest(async () => {
    await store.get('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b');
    await store.save('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b', patch);
  });
  assert.equal(clients.opens(), 1);
});

test('two concurrent requests open two clients', async () => {
  process.env.DATABASE_URL = 'postgres://pay-concurrent';
  const clients = useFactory();
  let release: () => void = () => undefined;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started = 0;

  const run = () =>
    runInStoreRequest(async () => {
      const store = dbStore();
      await store.get('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b');
      started += 1;
      if (started < 2) await hold;
      else release();
      await store.save('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b', patch);
    });

  await Promise.all([run(), run()]);
  assert.equal(clients.opens(), 2);
});

test('outside a request the module client is reused', async () => {
  process.env.DATABASE_URL = 'postgres://pay-module';
  const clients = useFactory();
  const store = dbStore();
  await store.get('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b');
  await store.save('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b', patch);
  await store.get('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b');
  assert.equal(clients.opens(), 1);
});

test('with no DATABASE_URL, get returns null and save is a no-op', async () => {
  delete process.env.DATABASE_URL;
  const clients = useFactory();
  const store = dbStore();
  assert.equal(await store.get('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b'), null);
  await store.save('6b1b3a0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b', patch);
  assert.equal(clients.opens(), 0);
});
