import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, test } from 'node:test';

import { applyPayBindings } from '../bindings.ts';

const prevUrl = process.env.DATABASE_URL;
const prevToken = process.env.SANDBOX_RAMP_TOKEN;
const prevUser = process.env.POLLAR_EXTERNAL_USER_ID;
const prevTreasury = process.env.TREASURY_SOLANA_SECRET;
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
  if (prevUser === undefined) delete process.env.POLLAR_EXTERNAL_USER_ID;
  else process.env.POLLAR_EXTERNAL_USER_ID = prevUser;
  if (prevTreasury === undefined) delete process.env.TREASURY_SOLANA_SECRET;
  else process.env.TREASURY_SOLANA_SECRET = prevTreasury;
  for (const method of consoleMethods) {
    const original = originalConsole.get(method);
    if (original) console[method] = original as (typeof console)[typeof method];
  }
});

test('cloudflare.config.ts declares the three secret names', () => {
  const source = readFileSync(new URL('../../cloudflare.config.ts', import.meta.url), 'utf8');
  assert.match(source, /SANDBOX_RAMP_TOKEN:\s*bindings\.secret\(\)/);
  assert.match(source, /TREASURY_SOLANA_SECRET:\s*bindings\.secret\(\)/);
  assert.match(source, /POLLAR_EXTERNAL_USER_ID:\s*bindings\.secret\(\)/);
  delete process.env.POLLAR_EXTERNAL_USER_ID;
  applyPayBindings({ POLLAR_EXTERNAL_USER_ID: 'x' });
  assert.equal(process.env.POLLAR_EXTERNAL_USER_ID, 'x');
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

test('the pollar user id and the treasury secret are copied and nothing is logged', () => {
  delete process.env.POLLAR_EXTERNAL_USER_ID;
  delete process.env.TREASURY_SOLANA_SECRET;
  applyPayBindings({
    POLLAR_EXTERNAL_USER_ID: 'ext-user',
    TREASURY_SOLANA_SECRET: 'treasury-secret',
  });
  assert.equal(process.env.POLLAR_EXTERNAL_USER_ID, 'ext-user');
  assert.equal(process.env.TREASURY_SOLANA_SECRET, 'treasury-secret');
  assert.equal(consoleCalls, 0);
  process.env.POLLAR_EXTERNAL_USER_ID = 'kept-user';
  process.env.TREASURY_SOLANA_SECRET = 'kept-treasury';
  applyPayBindings({ POLLAR_EXTERNAL_USER_ID: '   ', TREASURY_SOLANA_SECRET: '' });
  assert.equal(process.env.POLLAR_EXTERNAL_USER_ID, 'kept-user');
  assert.equal(process.env.TREASURY_SOLANA_SECRET, 'kept-treasury');
  assert.equal(consoleCalls, 0);
});
