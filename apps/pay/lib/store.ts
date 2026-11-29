import { AsyncLocalStorage } from 'node:async_hooks';

import postgres from 'postgres';

import type { Patch, Row } from './funding.ts';

export interface FundingStore {
  get(id: string): Promise<Row | null>;
  save(id: string, patch: Patch): Promise<void>;
  /**
   * Marks a quoted row as transfer_signed and stores the signed transaction
   * on ramp_link. ramp_link is that transaction, not an order link.
   * The status check is the double-send guard. A row already transfer_signed
   * returns the stored transaction instead.
   */
  claimTransfer(id: string, signedTxBase64: string): Promise<string | null>;
  /**
   * Demo checkout only. Sets status to paid even when ramp_order_id is set.
   * save cannot do this: it is guarded by ramp_order_id is null.
   */
  markPaid(id: string): Promise<boolean>;
}

export function memoryStore(seed: Row[] = []): FundingStore {
  const rows = new Map(seed.map((row) => [row.id, row]));
  return {
    async get(id) {
      return rows.get(id) ?? null;
    },
    async save(id, patch) {
      const row = rows.get(id);
      if (!row) return;
      rows.set(id, { ...row, ...patch });
    },
    async claimTransfer(id, signedTxBase64) {
      const row = rows.get(id);
      if (!row) return null;
      if (row.status === 'transfer_signed' && row.ramp_link) return row.ramp_link;
      if (row.status !== 'quoted' || !row.ramp_order_id) return null;
      rows.set(id, { ...row, status: 'transfer_signed', ramp_link: signedTxBase64 });
      return signedTxBase64;
    },
    async markPaid(id) {
      const row = rows.get(id);
      if (!row) return false;
      rows.set(id, { ...row, status: 'paid' });
      return true;
    },
  };
}

export function rowFromDb(raw: Record<string, unknown>): Row {
  return {
    id: String(raw.id),
    wallet: String(raw.wallet),
    amount_ars: Number(raw.amount_ars),
    concept: String(raw.concept),
    expires_at: new Date(String(raw.expires_at)).toISOString(),
    ramp_order_id: raw.ramp_order_id == null ? null : String(raw.ramp_order_id),
    ramp_link: raw.ramp_link == null ? null : String(raw.ramp_link),
    quoted_usdc: raw.quoted_usdc == null ? null : Number(raw.quoted_usdc),
    status: String(raw.status),
  };
}

type Sql = ReturnType<typeof postgres>;
type OpenClient = (url: string) => Sql;

function defaultOpen(url: string): Sql {
  return postgres(url, { prepare: false, max: 1, idle_timeout: 20 });
}

let openClient: OpenClient = defaultOpen;

/**
 * Tests only. Replaces the constructor that opens a client and drops the
 * module cache so the next open is counted without a database.
 */
export function __setPostgresFactoryForTests(next?: OpenClient): void {
  openClient = next ?? defaultOpen;
  cached = undefined;
}

let cached: Sql | undefined;

/**
 * One Postgres client for the request running `fn`.
 *
 * get and save in that request share it. The client is not closed when `fn`
 * returns; an idle connection closes itself. Outside a request the module
 * cache is the one this file already kept.
 */
const requestClients = new AsyncLocalStorage<{ client?: Sql }>();

export function runInStoreRequest<T>(fn: () => T): T {
  return requestClients.run({}, fn);
}

function sql(): Sql | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const scope = requestClients.getStore();
  if (scope) {
    if (!scope.client) scope.client = openClient(url);
    return scope.client;
  }
  if (!cached) cached = openClient(url);
  return cached;
}

export function dbStore(): FundingStore {
  return {
    async get(id) {
      const db = sql();
      if (!db) return null;
      const rows = await db<Record<string, unknown>[]>`
        select id, wallet, amount_ars, concept, expires_at, ramp_order_id, ramp_link, quoted_usdc, status
        from funding_request where id = ${id}
      `;
      const row = rows[0];
      return row ? rowFromDb(row) : null;
    },
    async save(id, patch) {
      const db = sql();
      if (!db) return;
      await db`
        update funding_request set
          ramp_order_id = ${patch.ramp_order_id},
          ramp_link = ${patch.ramp_link},
          quoted_usdc = ${patch.quoted_usdc},
          status = ${patch.status}
        where id = ${id} and ramp_order_id is null
      `;
    },
    async claimTransfer(id, signedTxBase64) {
      const db = sql();
      if (!db) return null;
      // ramp_link stores the signed transaction. Only a quoted row with an
      // order id can move, so a second caller cannot sign a different one.
      const updated = await db<Record<string, unknown>[]>`
        update funding_request set
          status = 'transfer_signed',
          ramp_link = ${signedTxBase64}
        where id = ${id} and status = 'quoted' and ramp_order_id is not null
        returning ramp_link
      `;
      const wrote = updated[0];
      if (wrote && wrote.ramp_link != null) return String(wrote.ramp_link);
      const held = await db<Record<string, unknown>[]>`
        select ramp_link from funding_request
        where id = ${id} and status = 'transfer_signed' and ramp_link is not null
      `;
      const row = held[0];
      return row && row.ramp_link != null ? String(row.ramp_link) : null;
    },
    async markPaid(id) {
      const db = sql();
      if (!db) return false;
      const updated = await db<Record<string, unknown>[]>`
        update funding_request set status = 'paid' where id = ${id} returning id
      `;
      return updated.length > 0;
    },
  };
}

/** Same client get/save use. Pay config reads the flag from this, not a second pool. */
export function storeClient(): Sql | null {
  return sql();
}

/** Postgres when the worker has a database. Otherwise an empty memory map. */
export function getStore(): FundingStore {
  return process.env.DATABASE_URL ? dbStore() : memoryStore();
}
