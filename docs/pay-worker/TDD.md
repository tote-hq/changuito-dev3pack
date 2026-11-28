# TDD — pay Worker

Issue: Deploy-ready code for apps/pay.

`apps/pay` builds and tests with Next, but nothing in it can be deployed to
Cloudflare yet. This issue adds the vinext wiring, the Worker entry, and the
Worker config. It also gives `lib/store.ts` one Postgres client per request.
It does not deploy. A deploy is a separate step, done once this is on main.

## Worker

- Its own Worker, named `changuito-pay`. It does not deploy into
  `changuito-sol`, and it does not share a name with any other app.
- One hostname: `pay.changuito.me`, `production: true`, `previews: false`.
  The config lists no other hostname. A deploy applies this list, so a second
  entry would move that hostname onto this Worker.
- `workersDev: true`, `previewUrls: false`, the same as landing and web.

## Files

### `apps/pay/package.json`

Add the same scripts landing and web use:

| Script | Command |
|---|---|
| `dev:vinext` | `vite dev --port 3126` |
| `build:vinext` | `vite build` |
| `preview:vinext` | `vite preview --host 127.0.0.1 --port 3126` |
| `deploy:vinext` | `node ../../scripts/deploy-vinext.mjs` |

No `postbuild` and no migrate step. Pay does not run migrations.

`deploy:vinext` goes through `scripts/deploy-vinext.mjs`, the same as web,
and not through landing's plain `vinext-cloudflare deploy --skip-build`.
After the first deploy, `SANDBOX_RAMP_TOKEN` is set on the dashboard. That
makes the dashboard the last writer of the script, and strict `cf deploy`
refuses the next build. The script relaxes that one check.

Add these packages at exactly the versions `apps/landing/package.json` pins:

- dependencies: `vinext` 1.4.3, `@vinext/cloudflare` 1.3.3,
  `react-server-dom-webpack` 19.3.1
- devDependencies: `vite` 8.3.6, `@cloudflare/vite-plugin` 2.0.0-beta.v.12,
  `@vitejs/plugin-react` 6.2.1, `@vitejs/plugin-rsc` 0.5.39,
  `cf` 1.0.0-beta.28

Refresh `package-lock.json` with `npm install` from the repo root.

### `apps/pay/vite.config.ts`

The same as landing's: `vinext()` plus `cloudflare({ viteEnvironment: { name:
'rsc', childEnvironments: ['ssr'] } })`, and the same CSS module naming. No
`allowedHosts`. Landing only needs those for its stats host rewrite.

### `apps/pay/cloudflare.config.ts`

```ts
const hyperdriveId = process.env.CHG_HYPERDRIVE_ID?.trim();
```

- `name: 'changuito-pay'`, `entrypoint: './worker.ts'`.
- `compatibilityDate` and `compatibilityFlags: ['nodejs_compat']` the same as
  landing. The landing comment explains why the date cannot move past what
  the pinned workerd starts.
- `assets` the same as landing (`htmlHandling: 'none'`,
  `notFoundHandling: 'none'`, `runWorkerFirst` with the `_next/static`
  exclusions).
- `env`: `ASSETS: bindings.assets()`, `NODE_ENV: bindings.text('production')`,
  and `HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId })` only when
  `hyperdriveId` is set.
- The Hyperdrive id is never hardcoded. With no id there is no binding, and
  the app runs without a database the way a fresh clone does.
- The config does not name `SANDBOX_RAMP_TOKEN`, `DATABASE_URL`, or any
  `SOLANA_*` variable. The token is a dashboard secret. Declaring it as text
  would put the value in the build, and a deploy without it would wipe it.

### `apps/pay/worker.ts`

```ts
import { env } from 'cloudflare:workers';
import handler from 'vinext/server/fetch-handler';
import { runInStoreRequest } from './lib/store.ts';
```

Per request, before the vinext handler runs:

1. Read `HYPERDRIVE.connectionString`, trimmed. If it is non-empty, copy it
   onto `process.env.DATABASE_URL`. Same idea as `apps/web/worker.ts`.
2. If `cfEnv.SANDBOX_RAMP_TOKEN` is a non-empty string, copy it onto
   `process.env.SANDBOX_RAMP_TOKEN`. `rampFromEnv()` reads `process.env`. With
   the token missing, it still returns `unavailable` and makes no call.
3. Return `runInStoreRequest(() => fetchHandler.fetch(request, cfEnv, ctx))`.

Neither value is logged, and neither is put in an error message or a response.

Put the copy logic in a small pure function, for example
`applyPayBindings(cfEnv, hyperdrive, target = process.env)` in
`lib/bindings.ts`, so tests can cover it without `cloudflare:workers`.

### `apps/pay/lib/store.ts`

Today `sql()` keeps one `postgres` client on the module variable `cached`. On
a Worker, Hyperdrive closes the socket when a request ends, so the next
request would get a dead client. And if two requests overlap, they share it.

Change:

- `const requestDb = new AsyncLocalStorage<{ client?: Sql }>()` from
  `node:async_hooks`.
- `export function runInStoreRequest<T>(fn: () => T): T` runs `fn` inside
  `requestDb.run({}, fn)`.
- `sql()`: inside a store, open one client the first time it is needed and
  keep it on the store. `get` and `save` in the same request share it.
  Outside a store (tests, `next dev`), keep today's module cache.
- The client is not ended when `fn` returns. `{ prepare: false, max: 1 }`
  stays, and an `idle_timeout` is added so an idle client closes itself.
- Add a test-only factory hook, for example
  `__setPostgresFactoryForTests(open?)`, so tests can count opened clients
  without a database.
- Do not import `apps/web/lib/db.ts`. Pay has its own copy of the pattern, a
  few lines long. A cross-app import would bring web's env rules and its
  error text into pay.
- `getStore()`, `dbStore()`, `memoryStore()` and `rowFromDb()` keep their
  signatures. The page and `/api/ramp-status` do not change.

## Database

The same Postgres as the shopper Worker, through Hyperdrive. The shopper app
writes `funding_request`. Pay reads it and updates it. The table comes from
migration `0014`, which already exists. Pay runs no migration and has no
`DIRECT_URL`.

## Deploy (after this is merged, not in this issue)

Workers Builds, once the docs are on main:

- Root `/`, branch `main`
- Build: `npm run build:vinext -w @changuito/pay`
- Deploy: `npm run deploy:vinext -w @changuito/pay`
- Build variable `CHG_HYPERDRIVE_ID`, marked secret
- After the first successful deploy, add `SANDBOX_RAMP_TOKEN` as a Worker
  secret, not plain text, then run a second build. The second build has to
  pass too. It is the one strict mode would refuse without
  `deploy-vinext.mjs`.

## Tests

In `apps/pay/lib/test/`, run under `--experimental-strip-types`. Relative
imports use the `.ts` extension, and there are no parameter properties.

- `store.test.ts`
  - Inside one `runInStoreRequest`, a `get` then a `save` open one client.
  - Two concurrent `runInStoreRequest` calls open two clients, and neither
    ends the other's.
  - Outside a request, repeated calls reuse the module client.
  - With no `DATABASE_URL`, `get` returns null and `save` is a no-op. This is
    today's behaviour.
- `bindings.test.ts`
  - A Hyperdrive connection string is copied onto `DATABASE_URL`. A missing
    or blank one leaves `DATABASE_URL` untouched.
  - A non-empty `SANDBOX_RAMP_TOKEN` is copied. A missing, empty, or
    non-string one is not.
  - Nothing is written to `console` (stub it and assert zero calls).

## Acceptance

From the repo root:

```
npm test -w @changuito/pay
npm run typecheck -w @changuito/pay
npm run build:vinext -w @changuito/pay                       # no CHG_HYPERDRIVE_ID
CHG_HYPERDRIVE_ID=00000000000000000000000000000000 npm run build:vinext -w @changuito/pay
```

After each build, the generated wrangler config:

- has `name` `changuito-pay`
- lists only `pay.changuito.me` under routes or domains
- does not contain the string `SANDBOX_RAMP_TOKEN`
- has a `HYPERDRIVE` binding only after the second run, with the dummy id

## Out of scope

- Any deploy, dashboard change, or DNS change.
- Any new screen or copy change. No UI spec.
- Migrations.

## Closed decisions

Each of these came out of the planning interview. The human chose the
recommended option by asking for this issue after the plan.

- **Which Worker?** Options: deploy into `changuito-sol`, or a new
  `changuito-pay`. Recommended: `changuito-pay`. Chosen.
- **Which hostnames?** Options: `pay.changuito.me` only, or that plus a
  `sol` path or alias. Recommended: `pay.changuito.me` only, production true,
  previews false. Chosen.
- **How is vinext wired?** Options: a custom setup, or the landing/web
  pattern with `dev:vinext`, `build:vinext`, `preview:vinext`,
  `deploy:vinext`. Recommended: the landing/web pattern, with no postbuild
  migrate. Chosen.
- **Which deploy command?** Options: landing's `vinext-cloudflare deploy
  --skip-build`, or `scripts/deploy-vinext.mjs`. Recommended:
  `deploy-vinext.mjs`, so the second build survives a dashboard secret write.
  Chosen.
- **Which package versions?** Options: latest, or the same pins as
  apps/landing. Recommended: the same pins as landing. Chosen.
- **Where does the Hyperdrive id come from?** Options: hardcode it, or read
  `CHG_HYPERDRIVE_ID` and omit the binding when it is absent. Recommended:
  read it and omit the binding when absent. Also, no `SANDBOX_RAMP_TOKEN`,
  `DATABASE_URL`, or `SOLANA_*` in the config. Chosen.
- **How do the bindings reach the app?** Options: read `cloudflare:workers`
  in app code, or copy the bindings onto `process.env` in `worker.ts`.
  Recommended: copy `HYPERDRIVE.connectionString` onto `DATABASE_URL`, and a
  non-empty `SANDBOX_RAMP_TOKEN` onto `process.env`, never logged. Chosen.
- **What is the Postgres client's lifetime?** Options: keep the module
  client, import web's `db.ts`, or use pay's own AsyncLocalStorage with one
  client per request. Recommended: pay's own AsyncLocalStorage, with the
  module cache kept outside a request. Chosen.
- **Which database?** Options: a separate database, or the shopper's
  Postgres. Recommended: the shopper's, because `funding_request` is written
  there. Migration 0014 already exists, and pay runs no migrations. Chosen.
- **How is it deployed?** Options: deploy from this issue, or ship the code
  and set up Workers Builds after merge. Recommended: code only. Workers
  Builds is set up later with the settings in the Deploy section. Chosen.
- **What is the scope?** Options: include a UI pass, or no new screen.
  Recommended: no new screen, English only, one issue, slug `pay-worker`.
  Chosen.
