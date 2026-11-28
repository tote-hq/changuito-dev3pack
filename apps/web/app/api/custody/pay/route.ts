import { requireHuman } from '@/lib/human-gate';
import { readSessionUser, sessionMismatchResponse } from '@/lib/session-match';
import { startCotoRealCheckout } from '@/lib/checkout/coto-real-start';
import { checkoutStore } from '@/lib/checkout/store';
import { bytesToHex, hexToBytes, orderIdForCart, payMayStart } from '@/lib/custody';
import { sendClose } from '@/lib/custody-chain';
import { markClosed, markPaying, rowForCart } from '@/lib/custody-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface PayBody {
  cartId?: unknown;
  fulfillment?: unknown;
  street?: unknown;
  number?: unknown;
  city?: unknown;
  complement?: unknown;
  postal?: unknown;
}

/**
 * Starts the Coto purchase from the amount and basket hash stored at lock.
 * The client cannot name a different amount. The row moves to paying first.
 */
export async function POST(req: Request): Promise<Response> {
  const gated = await requireHuman(req);
  if (gated) return gated;
  const user = await readSessionUser(req);
  if (!user.ok && user.mismatch) return sessionMismatchResponse(req);
  if (!user.ok) return Response.json({ error: 'sign_in' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as PayBody | null;
  const cartId = typeof body?.cartId === 'string' ? body.cartId : '';
  const fulfillment = body?.fulfillment === 'pickup' ? 'pickup' : body?.fulfillment === 'home' ? 'home' : null;
  const city = typeof body?.city === 'string' ? body.city.trim() : '';
  const postal = typeof body?.postal === 'string' ? body.postal.trim() : '';
  if (!cartId.startsWith('coto-') || !fulfillment || !city || !postal) {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const orderId = bytesToHex(orderIdForCart(cartId));
  const rec = await checkoutStore().get(orderId);
  if (!rec || rec.settlement !== 'solana' || rec.buyer !== user.address || rec.cartId !== cartId) {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }
  const row = await rowForCart(cartId);
  if (!row || !payMayStart(row.status) || row.amount === null || row.basketHash === null) {
    return Response.json({ error: 'not_locked' }, { status: 409 });
  }
  const street = typeof body?.street === 'string' ? body.street.trim() : '';
  const number = typeof body?.number === 'string' ? body.number.trim() : '';
  if (fulfillment === 'home' && (!street || !number)) {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const paying = await markPaying(cartId);
  if (!paying) return Response.json({ error: 'not_locked' }, { status: 409 });
  rec.fulfillment = fulfillment;
  rec.city = city;
  rec.postalCode = postal;
  rec.amount = row.amount;
  rec.basketHash = row.basketHash;
  if (fulfillment === 'home') {
    rec.resolvedAddress = {
      street,
      number,
      city,
      ...(typeof body?.complement === 'string' && body.complement.trim() ? { complement: body.complement.trim() } : {}),
      postalCode: postal,
    };
  }
  await checkoutStore().set(rec);
  const started = await startCotoRealCheckout(rec, undefined);
  if (rec.jobId === 'none') {
    const order = hexToBytes(orderId);
    const buyer = row.buyer ?? '';
    if (order && buyer) {
      const closed = await sendClose({ kind: 'refund', orderId: order, buyer }).catch(() => null);
      if (closed?.sent) await markClosed(cartId, 'paying', 'refunded', closed.signature);
    }
  }
  return started;
}
