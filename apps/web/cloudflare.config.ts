import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

const publicNames = [
  "NEXT_PUBLIC_POLLAR_API_KEY",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "NEXT_PUBLIC_GA_MEASUREMENT_ID",
  "NEXT_PUBLIC_META_PIXEL_ID",
  "NEXT_PUBLIC_CLARITY_PROJECT_ID",
  "NEXT_PUBLIC_POSTHOG_KEY",
] as const;

// Present only for the machine that builds. Absent keys stay on the dashboard
// instead of being wiped by a deploy that does not have them.
const publicEnv = Object.fromEntries(
  publicNames.flatMap((name) => {
    const value = process.env[name];
    return value ? [[name, bindings.text(value)]] : [];
  }),
);

// The testnet contracts the live Worker calls, as set on its dashboard. They
// are runtime variables, so the build machine does not have them, and a deploy
// that left them out would delete them; strict mode refuses that deploy
// instead. Pinned here rather than read from deployments.json, which lags the
// upgradeable escrow. Moving the shop to another contract means changing these
// and the dashboard together. The mainnet pair stays undeclared on purpose.
const contractIds = {
  STELLAR_ESCROW_ID: bindings.text("CA4BDF4U65OHCO6AB4KRJWBRZ4BJBZURDFNFKJDEZAKQRCUNJZFLN72S"),
  STELLAR_USDC_ID: bindings.text("CAOPLEE4NVOVEBYRO7NHG5K4FEML5O5C5AATYBK4FCDLYRAJFZWBNN3E"),
};

// Soroban RPC, same reason as the contract ids: a deploy that left them out
// would delete the dashboard binding, and strict mode refuses that. Testnet
// is Gateway; mainnet stays on the host the app already uses. Changing either
// means changing this and the dashboard together.
const rpcUrls = {
  STELLAR_RPC_URL: bindings.text("https://soroban-rpc.testnet.stellar.gateway.fm"),
  STELLAR_RPC_URL_MAINNET: bindings.text("https://mainnet.sorobanrpc.com"),
};

// Solana custody on devnet. Public values only: the program is the one in the
// README, the RPC is the public devnet endpoint, and the rate is ARS per USDC as
// the Pollar sandbox ramp quotes it (GET /api/ramp/v1/info). Declared here for
// the same reason as the ids above: a strict deploy deletes dashboard variables
// this file leaves out. SOLANA_RESOLVER_SECRET is a secret and stays on the
// dashboard.
const solanaCustody = {
  SOLANA_ESCROW_ID: bindings.text("uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL"),
  SOLANA_RPC_URL: bindings.text("https://api.devnet.solana.com"),
  USDC_ARS_RATE: bindings.text("1450"),
};

// Coto real checkout is on for this Worker. A plain var the config omits makes
// the strict deploy abort, the same way an unpinned contract id does. The
// admin session key is a secret and stays on the dashboard: a plain copy of
// it is what the deploy refused.
const cotoReal = {
  COTO_REAL_ENABLED: bindings.text("1"),
};

// Per-address request limits on /api, counted by Workers Rate Limiting. The
// numbers match RATE_PER_MINUTE in lib/api-limits.ts (a test checks they do).
// These are Worker bindings only. They change no zone or dashboard setting.
const rateLimits = {
  RATE_CHAT: bindings.rateLimit({ namespace: "52101", simple: { limit: 8, period: 60 } }),
  RATE_SENSITIVE: bindings.rateLimit({ namespace: "52102", simple: { limit: 30, period: 60 } }),
  RATE_GAME: bindings.rateLimit({ namespace: "52103", simple: { limit: 1500, period: 60 } }),
  RATE_API: bindings.rateLimit({ namespace: "52104", simple: { limit: 240, period: 60 } }),
};

// Which Postgres this Worker reaches is a decision, not a default: the
// database is a privacy boundary between the two apps. No id, no binding, and
// the app runs without a database the way a fresh clone does.
const hyperdriveId = process.env.CHG_HYPERDRIVE_ID?.trim();

export default defineConfig({
  worker: defineWorker({
    // Workers Builds for this repo deploys into changuito-sol. The name has
    // to match that Worker: cf deploy refuses a wrangler name of
    // changuito-web. app.changuito.me and admin.changuito.me stay on
    // changuito-web, and ste.changuito.me stays on changuito-ste. Listing
    // either here would move the hostname onto this Worker.
    name: "changuito-sol",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-11-02",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    // The hostname this Worker already owns. A deploy applies this list, so
    // sol.changuito.me is declared and the other shop hostnames are not.
    domains: [
      { hostname: "sol.changuito.me", production: true, previews: false },
    ],
    workersDev: true,
    previewUrls: false,
    // Refunds a vault that is still Locked 15 minutes after the lock.
    triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
    env: {
      ASSETS: bindings.assets(),
      // The app reads NODE_ENV at runtime, and on a Worker process.env holds
      // only the bindings. Without this every fail-closed rule (the human
      // gate, the faucet and real-mode lists, the quotas, the session secret)
      // takes its development branch and opens.
      NODE_ENV: bindings.text("production"),
      ...(hyperdriveId ? { HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }) } : {}),
      ...contractIds,
      ...rpcUrls,
      ...solanaCustody,
      ...cotoReal,
      ...rateLimits,
      ...publicEnv,
    },
  }),
});
