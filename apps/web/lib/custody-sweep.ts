/**
 * Refunds vaults that are still Locked 15 minutes after the lock.
 * A row in `paying` is not selected. Funding-link expiry is not an input.
 */
import { dueForRefund, hexToBytes } from './custody.ts';
import { sendClose } from './custody-chain.ts';
import { listRefundDue, markClosed } from './custody-db.ts';

export async function sweepCustodyRefunds(now = Date.now()): Promise<number> {
  const rows = await listRefundDue(now);
  let refunded = 0;
  for (const row of rows) {
    if (!dueForRefund({ custody_status: row.status, custody_locked_at: row.lockedAt }, now)) continue;
    if (!row.orderId || !row.buyer || !row.cartId) continue;
    const orderId = hexToBytes(row.orderId);
    if (!orderId) continue;
    try {
      const closed = await sendClose({ kind: 'refund', orderId, buyer: row.buyer });
      if (!closed.sent) continue;
      await markClosed(row.cartId, 'locked', 'refunded', closed.signature);
      refunded += 1;
    } catch (err) {
      console.error('[custody] refund', err instanceof Error ? err.name : 'error');
    }
  }
  return refunded;
}
