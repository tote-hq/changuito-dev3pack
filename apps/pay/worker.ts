import handler from 'vinext/server/fetch-handler';

import { applyPayBindings } from './lib/bindings.ts';
import { runInStoreRequest } from './lib/store.ts';

/**
 * Worker entry. The app keeps reading DATABASE_URL and SANDBOX_RAMP_TOKEN.
 * Bindings are copied onto those names before the request, and the token is
 * never logged. Pages and tests do not import cloudflare:workers.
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
