import assert from 'node:assert/strict';
import { test } from 'node:test';

import { usdcFromRpc, usdcRose } from '../usdc-rpc.ts';

function row(uiAmount: unknown, uiAmountString: unknown) {
  return {
    account: { data: { parsed: { info: { tokenAmount: { uiAmount, uiAmountString } } } } },
  };
}

test('an empty token account list is zero and an error is null', () => {
  assert.equal(usdcFromRpc({ result: { value: [] } }), 0);
  assert.equal(usdcFromRpc({ error: 'nope' }), null);
  assert.equal(usdcFromRpc(null), null);
});

test('uiAmountString is used when uiAmount is missing', () => {
  assert.equal(usdcFromRpc({ result: { value: [row(null, '20')] } }), 20);
  assert.equal(usdcFromRpc({ result: { value: [row(null, '20.5')] } }), 20.5);
  assert.equal(usdcFromRpc({ result: { value: [row(2, null)] } }), 2);
  assert.equal(usdcFromRpc({ result: { value: [row(null, null)] } }), null);
});

test('a null read is never a rise and before plus quoted is a rise', () => {
  assert.equal(usdcRose(null, 5, 2), false);
  assert.equal(usdcRose(1, null, 2), false);
  assert.equal(usdcRose(null, null, 2), false);
  assert.equal(usdcRose(1, 1 + 2, 2), true);
  assert.equal(usdcRose(1, 1 + 2 - 2e-6, 2), false);
});
