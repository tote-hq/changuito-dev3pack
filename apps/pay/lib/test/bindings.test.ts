import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { applyPayBindings } from '../bindings.ts';

const prevUrl = process.env.DATABASE_URL;
const prevToken = process.env.SANDBOX_RAMP_TOKEN;
const consoleMethods = ['log', 'info', 'warn', 'error', 'debug'] as const;
const originalConsole = new Map<(typeof consoleMethods)[number], (...args: unknown[]) => void>();
let consoleCalls = 0;

beforeEach(() => {
  consoleCalls = 0;
  for (const method of consoleMethods) {
    originalConsole.set(method, console[method]);
    console[method] = () => {
      consoleCalls += 1;
    };
  }
});

afterEach(() => {
  if (prevUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = prevUrl;
  if (prevToken === undefined) delete process.env.SANDBOX_RAMP_TOKEN;
  else process.env.SANDBOX_RAMP_TOKEN = prevToken;
  for (const method of consoleMethods) {
    const original = originalConsole.get(method);
    if (original) console[method] = original as (typeof console)[typeof method];
  }
});

test('a connection string is copied onto DATABASE_URL', () => {
  delete process.env.DATABASE_URL;
  applyPayBindings({ HYPERDRIVE: { connectionString: 'postgres://hyperdrive/pay' } });
  assert.equal(process.env.DATABASE_URL, 'postgres://hyperdrive/pay');
  assert.equal(consoleCalls, 0);
});

test('a missing or blank connection string leaves DATABASE_URL untouched', () => {
  process.env.DATABASE_URL = 'postgres://already';
  applyPayBindings({});
  assert.equal(process.env.DATABASE_URL, 'postgres://already');
  applyPayBindings({ HYPERDRIVE: {} });
  assert.equal(process.env.DATABASE_URL, 'postgres://already');
  applyPayBindings({ HYPERDRIVE: { connectionString: '' } });
  assert.equal(process.env.DATABASE_URL, 'postgres://already');
  applyPayBindings({ HYPERDRIVE: { connectionString: '   ' } });
  assert.equal(process.env.DATABASE_URL, 'postgres://already');
  applyPayBindings(null);
  assert.equal(process.env.DATABASE_URL, 'postgres://already');
  assert.equal(consoleCalls, 0);
});

test('a non-empty ramp token is copied', () => {
  delete process.env.SANDBOX_RAMP_TOKEN;
  applyPayBindings({ SANDBOX_RAMP_TOKEN: 'ramp-secret' });
  assert.equal(process.env.SANDBOX_RAMP_TOKEN, 'ramp-secret');
  assert.equal(consoleCalls, 0);
});

test('a missing, empty, or non-string token is not copied', () => {
  process.env.SANDBOX_RAMP_TOKEN = 'kept';
  applyPayBindings({});
  assert.equal(process.env.SANDBOX_RAMP_TOKEN, 'kept');
  applyPayBindings({ SANDBOX_RAMP_TOKEN: '' });
  assert.equal(process.env.SANDBOX_RAMP_TOKEN, 'kept');
  applyPayBindings({ SANDBOX_RAMP_TOKEN: '   ' });
  assert.equal(process.env.SANDBOX_RAMP_TOKEN, 'kept');
  applyPayBindings({ SANDBOX_RAMP_TOKEN: 12 });
  assert.equal(process.env.SANDBOX_RAMP_TOKEN, 'kept');
  applyPayBindings({ SANDBOX_RAMP_TOKEN: { token: 'ramp-secret' } });
  assert.equal(process.env.SANDBOX_RAMP_TOKEN, 'kept');
  assert.equal(consoleCalls, 0);
});
