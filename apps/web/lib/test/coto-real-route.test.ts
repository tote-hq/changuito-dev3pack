import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { GET, __setCotoRealRouteForTests } from '../../app/api/checkout/coto-real/route.ts';

const WALLET = '57NLdwkHrqRrmydcVzWLQup4D5yRuC6W4MHqYeuYUgFi';

afterEach(() => {
  __setCotoRealRouteForTests({ session: null, flag: null, demo: null });
});

describe('GET /api/checkout/coto-real', () => {
  it('returns flag when the flag is on and a session exists', async () => {
    __setCotoRealRouteForTests({
      session: async () => ({ ok: true, address: WALLET }),
      flag: async () => true,
    });
    const res = await GET(new Request('https://sol.changuito.me/api/checkout/coto-real'));
    assert.deepEqual(await res.json(), { allowed: true, reason: 'flag' });
  });

  it('returns no_session when there is no session', async () => {
    __setCotoRealRouteForTests({
      session: async () => ({ ok: false }),
      flag: async () => true,
    });
    const res = await GET(new Request('https://sol.changuito.me/api/checkout/coto-real'));
    assert.deepEqual(await res.json(), { allowed: false, reason: 'no_session' });
  });

  it('returns demo_checkout for a signed session when the demo flag is on', async () => {
    __setCotoRealRouteForTests({
      session: async () => ({ ok: true, address: WALLET }),
      flag: async () => false,
      demo: async () => true,
    });
    const res = await GET(new Request('https://sol.changuito.me/api/checkout/coto-real'));
    assert.deepEqual(await res.json(), { allowed: true, reason: 'demo_checkout', demo: true });
  });

  it('returns no_session for a guest when the demo flag is on', async () => {
    __setCotoRealRouteForTests({
      session: async () => ({ ok: false }),
      flag: async () => false,
      demo: async () => true,
    });
    const res = await GET(new Request('https://sol.changuito.me/api/checkout/coto-real'));
    assert.deepEqual(await res.json(), { allowed: false, reason: 'no_session' });
  });
});
