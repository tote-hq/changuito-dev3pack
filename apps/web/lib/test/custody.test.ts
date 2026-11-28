import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LOCKED_CART_COPY,
  arsCentavosToUsdcBase,
  basketHashForCard,
  bytesToHex,
  cartAfterRefund,
  cartChangeBlocked,
  confirmedCustodyStatus,
  dueForRefund,
  lockedCartMessage,
  orderIdForCart,
  parseVaultAccount,
  reissuedCotoCartId,
  type ParsedVault,
} from '../custody.ts';
import { buildLockTransaction, decodeLock, isOnCurve } from '../custody-tx.ts';
import { RESOLVER, TREASURY } from '../funding-link.ts';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

describe('ARS to USDC', () => {
  it('rounds up to 6 decimals and leaves an exact division alone', () => {
    assert.equal(arsCentavosToUsdcBase(100, '1500'), 667n);
    assert.equal(arsCentavosToUsdcBase(150_000, '1500'), 1_000_000n);
    assert.equal(arsCentavosToUsdcBase(1, '3'), 3334n);
    assert.equal(arsCentavosToUsdcBase(1, '1.5'), 6667n);
    assert.equal(arsCentavosToUsdcBase(0, '1500'), null);
    assert.equal(arsCentavosToUsdcBase(100, ''), null);
    assert.equal(arsCentavosToUsdcBase(100, '0'), null);
  });
});

describe('order id and basket hash', () => {
  it('is sha256 of the cart id and of the card print', () => {
    const cartId = 'coto-11111111-1111-4111-8111-111111111111';
    const card = `${cartId}|2982099||0:sku:1:2982099:1`;
    assert.equal(bytesToHex(orderIdForCart(cartId)), createHash('sha256').update(cartId, 'utf8').digest('hex'));
    assert.equal(bytesToHex(basketHashForCard(card)), createHash('sha256').update(card, 'utf8').digest('hex'));
    assert.equal(orderIdForCart(cartId).length, 32);
    assert.notEqual(bytesToHex(orderIdForCart(cartId)), bytesToHex(orderIdForCart(`${cartId}x`)));
    assert.notEqual(bytesToHex(basketHashForCard(card)), bytesToHex(basketHashForCard(`${card}|note`)));
  });
});

describe('cart changes while locked', () => {
  it('refuses locked and paying, and the tool sentence is the shopper copy', () => {
    assert.equal(cartChangeBlocked('locked'), true);
    assert.equal(cartChangeBlocked('paying'), true);
    assert.equal(cartChangeBlocked('settled'), false);
    assert.equal(cartChangeBlocked('refunded'), false);
    assert.equal(cartChangeBlocked(null), false);
    assert.equal(lockedCartMessage('en'), LOCKED_CART_COPY.en);
    assert.equal(lockedCartMessage('es'), LOCKED_CART_COPY.es);
  });
});

describe('refund cron', () => {
  it('skips paying rows and rows younger than 15 minutes', () => {
    const now = Date.parse('2026-11-28T18:00:00.000Z');
    const old = new Date(now - 15 * 60 * 1000 - 1).toISOString();
    const young = new Date(now - 14 * 60 * 1000).toISOString();
    assert.equal(dueForRefund({ custody_status: 'locked', custody_locked_at: old }, now), true);
    assert.equal(dueForRefund({ custody_status: 'paying', custody_locked_at: old }, now), false);
    assert.equal(dueForRefund({ custody_status: 'locked', custody_locked_at: young }, now), false);
    assert.equal(dueForRefund({ custody_status: 'settled', custody_locked_at: old }, now), false);
    assert.equal(dueForRefund({ custody_status: 'refunded', custody_locked_at: old }, now), false);
  });
});

describe('refund cart id', () => {
  it('issues a new coto id and keeps the lines', () => {
    const lines = [{ id: 'sku-1', quantity: 2 }];
    const nextId = reissuedCotoCartId('22222222-2222-4222-8222-222222222222');
    const next = cartAfterRefund({ cartId: 'coto-old', lines, nextId });
    assert.match(next.cartId, /^coto-/);
    assert.notEqual(next.cartId, 'coto-old');
    assert.deepEqual(next.lines, lines);
    assert.notEqual(next.lines, lines);
  });
});

describe('custody status is not a browser field', () => {
  it('marks locked only from the vault account', () => {
    const buyer = new Uint8Array(32).fill(4);
    const basket = new Uint8Array(32).fill(9);
    const vault = lockedVault({ buyer, basket, amount: 667n });
    assert.equal(confirmedCustodyStatus(vault, { amount: 667n, basket, buyer }), 'locked');
    assert.equal(confirmedCustodyStatus(vault, { amount: 668n, basket, buyer }), null);
    assert.equal(confirmedCustodyStatus({ ...vault, status: 'settled' }, { amount: 667n, basket, buyer }), null);
    assert.equal(confirmedCustodyStatus(null, { amount: 667n, basket, buyer }), null);
  });

  it('no route reads custody_status off the request body', () => {
    const hits = routeFiles(join(root, 'app', 'api')).filter((file) => {
      const source = readFileSync(file, 'utf8');
      return /body\.custody_status|raw\.custody_status|custody_status\s*[:=][^\n]*body/.test(source);
    });
    assert.deepEqual(hits, []);
  });
});

describe('lock transaction', () => {
  it('round-trips the lock instruction and stays off the ed25519 curve for the vault', () => {
    const orderId = orderIdForCart('coto-aaa');
    const basket = basketHashForCard('print');
    const blockhash = new Uint8Array(32).fill(7);
    const built = buildLockTransaction({
      programId: TREASURY,
      buyer: RESOLVER,
      orderId,
      amount: 667n,
      basket,
      recentBlockhash: blockhash,
    });
    assert.equal(built.message[0], 0x80);
    assert.equal(isOnCurve(built.vault), false);
    const decoded = decodeLock(built.transaction, TREASURY);
    assert.ok(decoded);
    assert.equal(decoded.amount, 667n);
    assert.equal(Buffer.from(decoded.orderId).toString('hex'), Buffer.from(orderId).toString('hex'));
    assert.equal(Buffer.from(decoded.basket).toString('hex'), Buffer.from(basket).toString('hex'));
  });
});

function lockedVault(input: { buyer: Uint8Array; basket: Uint8Array; amount: bigint }): ParsedVault {
  const data = new Uint8Array(105);
  data[0] = 1;
  data.set(input.buyer, 1);
  const amount = Buffer.alloc(8);
  amount.writeBigUInt64LE(input.amount);
  data.set(amount, 33);
  data.set(input.basket, 41);
  data.set(new Uint8Array(32).fill(2), 73);
  const parsed = parseVaultAccount(data);
  if (!parsed) throw new Error('vault');
  return parsed;
}

function routeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...routeFiles(path));
    else if (name === 'route.ts') out.push(path);
  }
  return out;
}
