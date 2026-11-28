/**
 * Custody columns on funding_request. The browser never writes the status.
 */
import { randomUUID } from 'node:crypto';

import { db, hasDatabase } from './db.ts';
import {
  isCustodyStatus,
  reissuedCotoCartId,
  type CustodyStatus,
} from './custody.ts';
import { FUNDING_CONCEPT } from './funding-link.ts';

export interface CustodyRow {
  id: string;
  cartId: string;
  status: CustodyStatus | null;
  orderId: string | null;
  basketHash: string | null;
  amount: string | null;
  buyer: string | null;
  lockedAt: string | null;
  lockSig: string | null;
  settleSig: string | null;
  refundSig: string | null;
}

interface SessionCart {
  snapshot(): { carts?: { coto?: string } };
  rememberCart(retailer: string, cartId: string): void;
}

export async function rowForCart(cartId: string): Promise<CustodyRow | null> {
  if (!hasDatabase() || !cartId) return null;
  const rows = await db()`
    select id, cart_id, custody_status, custody_order_id, custody_basket_hash,
           custody_amount::text as custody_amount, custody_buyer,
           custody_locked_at, custody_lock_sig, custody_settle_sig, custody_refund_sig
    from funding_request
    where cart_id = ${cartId}
    order by created_at desc
    limit 1
  `;
  return rows[0] ? readRow(rows[0]) : null;
}

export async function statusForCart(cartId: string): Promise<CustodyStatus | null> {
  const row = await rowForCart(cartId);
  return row?.status ?? null;
}

export async function writeLocked(input: {
  cartId: string;
  orderIdHex: string;
  basketHex: string;
  amount: bigint;
  buyer: string;
  amountArs: number;
  lockSig: string;
}): Promise<void> {
  const existing = await rowForCart(input.cartId);
  if (existing?.status === 'locked' || existing?.status === 'paying' || existing?.status === 'settled') return;
  if (existing) {
    await db()`
      update funding_request set
        wallet = ${input.buyer},
        amount_ars = ${input.amountArs},
        custody_order_id = ${input.orderIdHex},
        custody_basket_hash = ${input.basketHex},
        custody_amount = ${input.amount.toString()}::bigint,
        custody_buyer = ${input.buyer},
        custody_status = 'locked',
        custody_locked_at = now(),
        custody_lock_sig = ${input.lockSig}
      where id = ${existing.id}::uuid
    `;
    return;
  }
  const id = randomUUID();
  const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await db()`
    insert into funding_request (
      id, wallet, amount_ars, concept, expires_at, status, cart_id,
      custody_order_id, custody_basket_hash, custody_amount, custody_buyer,
      custody_status, custody_locked_at, custody_lock_sig
    ) values (
      ${id}::uuid, ${input.buyer}, ${input.amountArs}, ${FUNDING_CONCEPT}, ${expires}, 'open', ${input.cartId},
      ${input.orderIdHex}, ${input.basketHex}, ${input.amount.toString()}::bigint, ${input.buyer},
      'locked', now(), ${input.lockSig}
    )
  `;
}

/** Moves locked → paying. False when the row was not locked. */
export async function markPaying(cartId: string): Promise<boolean> {
  if (!hasDatabase()) return false;
  const rows = await db()`
    update funding_request
    set custody_status = 'paying'
    where cart_id = ${cartId} and custody_status = 'locked'
    returning id
  `;
  return rows.length > 0;
}

export async function markClosed(
  cartId: string,
  from: 'locked' | 'paying',
  next: 'settled' | 'refunded',
  signature: string,
): Promise<void> {
  if (!hasDatabase()) return;
  if (next === 'settled') {
    if (signature) {
      await db()`
        update funding_request
        set custody_status = 'settled', custody_settle_sig = ${signature}
        where cart_id = ${cartId} and custody_status = ${from}
      `;
      return;
    }
    await db()`
      update funding_request
      set custody_status = 'settled'
      where cart_id = ${cartId} and custody_status = ${from}
    `;
    return;
  }
  if (signature) {
    await db()`
      update funding_request
      set custody_status = 'refunded', custody_refund_sig = ${signature}
      where cart_id = ${cartId} and custody_status = ${from}
    `;
    return;
  }
  await db()`
    update funding_request
    set custody_status = 'refunded'
    where cart_id = ${cartId} and custody_status = ${from}
  `;
}

export async function listRefundDue(now = Date.now()): Promise<CustodyRow[]> {
  if (!hasDatabase()) return [];
  const cutoff = new Date(now - 15 * 60 * 1000).toISOString();
  const rows = await db()`
    select id, cart_id, custody_status, custody_order_id, custody_basket_hash,
           custody_amount::text as custody_amount, custody_buyer,
           custody_locked_at, custody_lock_sig, custody_settle_sig, custody_refund_sig
    from funding_request
    where custody_status = 'locked' and custody_locked_at < ${cutoff}
  `;
  return rows.map((row) => readRow(row));
}

/** A refunded Coto basket gets a new id. Lines stay on the session. */
export async function reissueRefundedCart(session: SessionCart): Promise<string | null> {
  const current = session.snapshot().carts?.coto;
  if (!current) return null;
  const status = await statusForCart(current);
  if (status !== 'refunded') return null;
  const next = reissuedCotoCartId(randomUUID());
  session.rememberCart('coto', next);
  return next;
}

function readRow(raw: Record<string, unknown>): CustodyRow {
  const status = isCustodyStatus(raw.custody_status) ? raw.custody_status : null;
  const locked = raw.custody_locked_at;
  return {
    id: String(raw.id),
    cartId: String(raw.cart_id ?? ''),
    status,
    orderId: textOrNull(raw.custody_order_id),
    basketHash: textOrNull(raw.custody_basket_hash),
    amount: textOrNull(raw.custody_amount),
    buyer: textOrNull(raw.custody_buyer),
    lockedAt: locked instanceof Date ? locked.toISOString() : textOrNull(locked),
    lockSig: textOrNull(raw.custody_lock_sig),
    settleSig: textOrNull(raw.custody_settle_sig),
    refundSig: textOrNull(raw.custody_refund_sig),
  };
}

function textOrNull(value: unknown): string | null {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  return null;
}
