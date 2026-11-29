import handler from 'vinext/server/fetch-handler';

import { applyPayBindings } from './lib/bindings.ts';
import { runInStoreRequest } from './lib/store.ts';

/**
 * Worker entry. The app reads DATABASE_URL, SANDBOX_RAMP_TOKEN,
 * POLLAR_EXTERNAL_USER_ID, and TREASURY_SOLANA_SECRET. Bindings are copied
 * onto those names before the request. None of them is logged. Pages and
 * tests do not import cloudflare:workers. This worker does not call Solana.
 */
const fetchHandler = handler as {
  fetch: (request: Request, env: unknown, ctx: unknown) => Response | Promise<Response>;
};

export default {
  fetch(request: Request, cfEnv: unknown, ctx: unknown) {
    applyPayBindings(cfEnv);
    return runInStoreRequest(() => fetchHandler.fetch(request, cfEnv, ctx));
  },
};
