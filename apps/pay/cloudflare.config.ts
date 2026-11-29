import { bindings, defineConfig, defineWorker } from 'cf/config';

// Which Postgres this Worker reaches is a decision, not a default. No id, no
// binding, and the id is never written into this file. Secrets stay on the
// dashboard. This file declares ASSETS, NODE_ENV, Hyperdrive, and the secret
// names SANDBOX_RAMP_TOKEN, TREASURY_SOLANA_SECRET, and POLLAR_EXTERNAL_USER_ID
// with no values. A deploy that omits any of those secret names drops the
// dashboard secret. The value is never written here.
const hyperdriveId = process.env.CHG_HYPERDRIVE_ID?.trim();
// Publishable Pollar key, the same name apps/web reads. Present only for the
// machine that builds. A missing key stays off this file so a deploy does not
// wipe a dashboard value, and the key itself is never a secret written here.
const pollarPublishableKey = process.env.NEXT_PUBLIC_POLLAR_API_KEY?.trim();

export default defineConfig({
  worker: defineWorker({
    // Own Worker. Do not deploy this app into changuito-sol.
    name: 'changuito-pay',
    entrypoint: './worker.ts',
    // Newest date the workerd pinned with this app can start. A later date
    // fails `vite preview` with ERR_RUNTIME_FAILURE.
    compatibilityDate: '2026-11-11',
    compatibilityFlags: ['nodejs_compat'],
    assets: {
      htmlHandling: 'none',
      notFoundHandling: 'none',
      runWorkerFirst: ['/*', '!/_next/static/*', '!/*/_next/static/*'],
    },
    // The one hostname this Worker serves. A deploy applies this list.
    // Preview traffic stays off it.
    domains: [{ hostname: 'pay.changuito.me', production: true, previews: false }],
    workersDev: true,
    previewUrls: false,
    env: {
      ASSETS: bindings.assets(),
      // The app reads NODE_ENV at runtime. On a Worker, process.env holds the
      // bindings.
      NODE_ENV: bindings.text('production'),
      // Names only. applyPayBindings copies the dashboard values onto
      // process.env before the page calls rampFromEnv. No token, no user id,
      // and no treasury key is written here.
      SANDBOX_RAMP_TOKEN: bindings.secret(),
      TREASURY_SOLANA_SECRET: bindings.secret(),
      POLLAR_EXTERNAL_USER_ID: bindings.secret(),
      ...(pollarPublishableKey ? { NEXT_PUBLIC_POLLAR_API_KEY: bindings.text(pollarPublishableKey) } : {}),
      ...(hyperdriveId ? { HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }) } : {}),
    },
  }),
});
