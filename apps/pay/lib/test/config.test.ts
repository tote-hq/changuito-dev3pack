import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { __setDemoCheckoutForTests, demoCheckout, flagOn } from '../config.ts';
import { __setPostgresFactoryForTests } from '../store.ts';

const prevUrl = process.env.DATABASE_URL;

afterEach(() => {
  __setDemoCheckoutForTests(null);
  __setPostgresFactoryForTests();
  if (prevUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = prevUrl;
});

test('true and "true" read as on', () => {
  assert.equal(flagOn(true), true);
  assert.equal(flagOn('true'), true);
});

test('false, a missing row and a throwing query read as off', async () => {
  assert.equal(flagOn(false), false);
  process.env.DATABASE_URL = 'postgres://pay-config';
  __setPostgresFactoryForTests(() => (() => Promise.resolve([])) as never);
  assert.equal(await demoCheckout(), false);

  __setDemoCheckoutForTests(null);
  __setPostgresFactoryForTests(() => (() => Promise.resolve([{ value: false }])) as never);
  assert.equal(await demoCheckout(), false);

  __setDemoCheckoutForTests(null);
  __setPostgresFactoryForTests(() => (() => Promise.reject(new Error('down'))) as never);
  assert.equal(await demoCheckout(), false);
});

test('a true config row reads as on', async () => {
  process.env.DATABASE_URL = 'postgres://pay-config-on';
  __setPostgresFactoryForTests(() => (() => Promise.resolve([{ value: true }])) as never);
  assert.equal(await demoCheckout(), true);
  __setDemoCheckoutForTests(null);
  __setPostgresFactoryForTests(() => (() => Promise.resolve([{ value: 'true' }])) as never);
  assert.equal(await demoCheckout(), true);
});
