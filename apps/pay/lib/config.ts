/**
 * Runtime switches from the `config` table, same keys as apps/web.
 * A missing row, a missing table or no database all read as off.
 */
import { storeClient } from './store.ts';

const TTL_MS = 15_000;

let cached: { at: number; on: boolean } | null = null;
let override: boolean | null = null;

/** Only a JSON `true` (or the string "true") turns a flag on. */
export function flagOn(value: unknown): boolean {
  return value === true || value === 'true';
}

/**
 * `demo_checkout` in the config table. When on, Ya Pagué marks the funding
 * row paid with no Pollar sign and no onchain send.
 * `npm run config -- set demo_checkout true` turns it on.
 */
export async function demoCheckout(): Promise<boolean> {
  if (override !== null) return override;
  const now = Date.now();
  if (cached && now - cached.at < TTL_MS) return cached.on;
  let on = false;
  const db = storeClient();
  if (db) {
    try {
      const rows = await db<{ value: unknown }[]>`select value from config where key = 'demo_checkout'`;
      on = flagOn(rows[0]?.value);
    } catch {
      on = false;
    }
  }
  cached = { at: now, on };
  return on;
}

/** Test-only. `null` clears the override and the cache. */
export function __setDemoCheckoutForTests(value: boolean | null): void {
  override = value;
  cached = null;
}
