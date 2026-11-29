import { env } from "cloudflare:workers";
import handler from "vinext/server/fetch-handler";

import { installRateLimiters } from "./lib/api-limits.ts";
import { applyContractIdBindings } from "./lib/contract-ids.ts";
import { sweepCustodyRefunds } from "./lib/custody-sweep.ts";
import { runInDbRequest } from "./lib/db.ts";
import { withManifestCharset } from "./lib/game/manifest-headers.ts";
import { proxyPostHog } from "./lib/posthog-proxy.ts";
import { applyRpcUrlBindings, applySolanaBindings } from "./lib/rpc-url.ts";

/**
 * Worker entry. The app keeps reading DATABASE_URL. Hyperdrive's connection
 * string is copied onto that name before the request, so the pages and the
 * tests do not import cloudflare:workers.
 */
const fetchHandler = handler as {
  fetch: (request: Request, env: unknown, ctx: unknown) => Response | Promise<Response>;
};

function applyRequestEnv(cfEnv: unknown): void {
  const binding = (env as { HYPERDRIVE?: { connectionString?: string } }).HYPERDRIVE;
  const url = binding?.connectionString?.trim();
  if (url) {
    process.env.DATABASE_URL = url;
    // Still stamped so a host with no request store does not reuse a socket
    // Hyperdrive has already closed. On this Worker the store below is what
    // keeps two overlapping requests from ending each other's client.
    process.env.CHG_DB_REQUEST = crypto.randomUUID();
  }
  // Contract ids are runtime bindings. Copy them before the handler reads
  // them, and do not bake the values into this file.
  applyContractIdBindings(cfEnv);
  // The per-address rate limiters the middleware and the chat read.
  installRateLimiters(cfEnv);
  applyRpcUrlBindings(cfEnv);
  applySolanaBindings(cfEnv);
}

export default {
  fetch(request: Request, cfEnv: unknown, ctx: unknown) {
    const proxied = proxyPostHog(request);
    if (proxied) return proxied;
    applyRequestEnv(cfEnv);
    return runInDbRequest(async () => withManifestCharset(request, await fetchHandler.fetch(request, cfEnv, ctx)));
  },
  scheduled(_controller: unknown, cfEnv: unknown, ctx: { waitUntil(promise: Promise<unknown>): void }) {
    applyRequestEnv(cfEnv);
    ctx.waitUntil(runInDbRequest(() => sweepCustodyRefunds()));
  },
};
