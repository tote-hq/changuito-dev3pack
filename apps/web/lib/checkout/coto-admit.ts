/**
 * Coto admission is a row, not an environment list.
 * A failed allowlist read admits nobody while `coto_pay_all_wallets` is off.
 * There is no COTO_REAL_ALLOWLIST fallback.
 * This path does not read a card. Payment uses the card saved on the Coto account.
 *
 * `coto_pay_all_wallets` admits a non-blank address without reading the
 * allowlist. `COTO_REAL_ENABLED === "1"` is still required.
 */

import { cotoPayAllWallets, demoCheckout } from '../config.ts';
import { db, hasDatabase } from '../db.ts';
import { DEFAULT_NETWORK } from '../deployments.ts';
import { admitCotoReal } from './coto-real.ts';

type FlagReader = (address: string) => Promise<boolean>;
type PayAllReader = () => Promise<boolean>;

let flags: FlagReader | null = null;
let payAll: PayAllReader | null = null;

export function __setCotoAdmitForTests(next: { flags?: FlagReader | null; payAll?: PayAllReader | null }): void {
  if ('flags' in next) flags = next.flags ?? null;
  if ('payAll' in next) payAll = next.payAll ?? null;
}

export async function cotoSandboxEnabled(address: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (flags) return flags(address);
  if (!hasDatabase(env)) return false;
  try {
    const rows = await db(env)`
      select 1 from allowlist
       where network = ${DEFAULT_NETWORK}
         and user_id = ${address}
         and coto_sandbox_enabled`;
    return rows.length > 0;
  } catch (err) {
    console.error('[checkout/coto] allowlist unreadable', err instanceof Error ? err.name : 'query');
    return false;
  }
}

export async function admitCotoRequest(address: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (await demoCheckout()) return address.trim().length > 0;
  const enabled = env.COTO_REAL_ENABLED === '1';
  if (!enabled) return admitCotoReal({ enabled: false, sandboxEnabled: false });
  const allWallets = payAll ? await payAll() : await cotoPayAllWallets();
  if (allWallets) {
    if (address.trim().length === 0) return false;
    return admitCotoReal({ enabled: true, sandboxEnabled: true });
  }
  return admitCotoReal({ enabled: true, sandboxEnabled: await cotoSandboxEnabled(address, env) });
}
