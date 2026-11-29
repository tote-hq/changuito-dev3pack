import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { __setCotoAdmitForTests, admitCotoRequest } from '../checkout/coto-admit.ts';
import { __setConfigForTests } from '../config.ts';

const WALLET = '57NLdwkHrqRrmydcVzWLQup4D5yRuC6W4MHqYeuYUgFi';
const env = process.env as Record<string, string | undefined>;
const previousEnabled = env.COTO_REAL_ENABLED;

afterEach(() => {
  __setCotoAdmitForTests({ flags: null, payAll: null });
  __setConfigForTests(null);
  if (previousEnabled === undefined) delete env.COTO_REAL_ENABLED;
  else env.COTO_REAL_ENABLED = previousEnabled;
});

describe('admitCotoRequest with demo_checkout', () => {
  it('admits a signed-in wallet when the flag is on without COTO_REAL_ENABLED', async () => {
    delete env.COTO_REAL_ENABLED;
    __setConfigForTests({ demo_checkout: true });
    assert.equal(await admitCotoRequest('6NJTCPcw2t2LSiVoLjhK4yxWn3AHee9SA2kFpcuctPTc'), true);
    assert.equal(await admitCotoRequest(''), false);
    assert.equal(await admitCotoRequest('   '), false);
  });

  it('keeps the current refusal when the flag is off and COTO_REAL_ENABLED is unset', async () => {
    delete env.COTO_REAL_ENABLED;
    __setConfigForTests({ demo_checkout: false });
    assert.equal(await admitCotoRequest(WALLET), false);
  });
});

describe('admitCotoRequest with coto_pay_all_wallets', () => {
  it('admits when the flag is on even if the allowlist is false or throws', async () => {
    env.COTO_REAL_ENABLED = '1';
    let calls = 0;
    __setCotoAdmitForTests({
      payAll: async () => true,
      flags: async () => {
        calls += 1;
        throw new Error('allowlist down');
      },
    });
    assert.equal(await admitCotoRequest(WALLET), true);

    __setCotoAdmitForTests({
      payAll: async () => true,
      flags: async () => {
        calls += 1;
        return false;
      },
    });
    assert.equal(await admitCotoRequest(WALLET), true);
    assert.equal(calls, 0);
  });

  it('does not admit when the flag is off and the allowlist is false', async () => {
    env.COTO_REAL_ENABLED = '1';
    __setCotoAdmitForTests({
      payAll: async () => false,
      flags: async () => false,
    });
    assert.equal(await admitCotoRequest(WALLET), false);
  });

  it('does not admit a blank address when the flag is on', async () => {
    env.COTO_REAL_ENABLED = '1';
    __setCotoAdmitForTests({
      payAll: async () => true,
      flags: async () => true,
    });
    assert.equal(await admitCotoRequest(''), false);
    assert.equal(await admitCotoRequest('   '), false);
  });
});
