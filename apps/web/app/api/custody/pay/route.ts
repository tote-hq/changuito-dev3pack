import { requireHuman } from '../../../../lib/human-gate.ts';
import { readSessionUser, sessionMismatchResponse } from '../../../../lib/session-match.ts';
import { asSimulatedCotoPurchase, settleBasis } from '../../../../lib/checkout/coto-guard.ts';
import { checkoutStore, type CheckoutRecord } from '../../../../lib/checkout/store.ts';
import { demoCheckout } from '../../../../lib/config.ts';
import { bytesToHex, orderIdForCart } from '../../../../lib/custody.ts';
import { markClosed, rowForCart } from '../../../../lib/custody-db.ts';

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
 * After the devnet lock, record a simulated Coto purchase.
 * No request is sent to Coto. No settle or refund transaction is broadcast.
 * The custody lock the shopper already signed is the only balance movement.
 */
export async function POST(req: Request): Promise<Response> {
  const gated = await requireHuman(req);
  if (gated) return gated;
  const user = await readSessionUser(req);
  if (!user.ok && user.mismatch) return sessionMismatchResponse(req);
  if (!user.ok) return Response.json({ error: 'sign_in' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as PayBody | null;
  const cartId = typeof body?.cartId === 'string' ? body.cartId : '';
  if (!cartId.startsWith('coto-')) return Response.json({ error: 'bad_request' }, { status: 400 });
  const orderId = bytesToHex(orderIdForCart(cartId));
  if (await demoCheckout()) {
    const fulfillment: CheckoutRecord['fulfillment'] =
      body?.fulfillment === 'pickup' ? 'pickup' : body?.fulfillment === 'home' ? 'home' : undefined;
    const city = typeof body?.city === 'string' ? body.city.trim() : '';
    const postal = typeof body?.postal === 'string' ? body.postal.trim() : '';
    const existing = await checkoutStore().get(orderId);
    const base: CheckoutRecord =
      existing && existing.buyer === user.address && existing.cartId === cartId
        ? existing
        : {
            settlement: 'solana',
            cartId,
            orderId,
            buyer: user.address,
            amount: '0',
            amountCents: 0,
            basketHash: '',
            arsPerUsd: 0,
            totalDisplay: '',
            retailer: 'coto',
            lines: [],
            handoffUrl: null,
            createdAt: Date.now(),
          };
    if (fulfillment) base.fulfillment = fulfillment;
    if (city) base.city = city;
    if (postal) base.postalCode = postal;
    const simulated = asSimulatedCotoPurchase(base);
    await checkoutStore().set(simulated);
    return Response.json({
      ok: true,
      paid: true,
      orderId: simulated.orderId,
      settleBasis: settleBasis(simulated),
    });
  }
  const rec = await checkoutStore().get(orderId);
  if (!rec || rec.settlement !== 'solana' || rec.buyer !== user.address || rec.cartId !== cartId) {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }
  if (rec.outcome === 'settled' && rec.mode === 'mock' && rec.retailer === 'coto' && rec.checkoutKind !== 'coto_real_v1') {
    return Response.json({ ok: true, orderId: rec.orderId, settleBasis: settleBasis(rec) });
  }
  const fulfillment = body?.fulfillment === 'pickup' ? 'pickup' : body?.fulfillment === 'home' ? 'home' : null;
  const city = typeof body?.city === 'string' ? body.city.trim() : '';
  const postal = typeof body?.postal === 'string' ? body.postal.trim() : '';
  if (!fulfillment || !city || !postal) return Response.json({ error: 'bad_request' }, { status: 400 });
  const street = typeof body?.street === 'string' ? body.street.trim() : '';
  const number = typeof body?.number === 'string' ? body.number.trim() : '';
  if (fulfillment === 'home' && (!street || !number)) {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const row = await rowForCart(cartId);
  if (!row || (row.status !== 'locked' && row.status !== 'paying') || row.amount === null || row.basketHash === null) {
    return Response.json({ error: 'not_locked' }, { status: 409 });
  }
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
  const simulated = asSimulatedCotoPurchase(rec);
  await checkoutStore().set(simulated);
  await markClosed(cartId, row.status === 'paying' ? 'paying' : 'locked', 'settled', '');
  return Response.json({ ok: true, orderId: simulated.orderId, settleBasis: settleBasis(simulated) });
}
