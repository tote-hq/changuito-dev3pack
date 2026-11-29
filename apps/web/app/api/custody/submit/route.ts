import { amountArsFromCentavos, base58Decode, base58Encode } from '@/lib/funding-link';
import { requireHuman } from '@/lib/human-gate';
import { readSessionUser, sessionMismatchResponse } from '@/lib/session-match';
import { asSimulatedCotoPurchase } from '@/lib/checkout/coto-guard';
import { checkoutStore } from '@/lib/checkout/store';
import {
  arsCentavosToUsdcBase,
  basketHashForCard,
  bytesEqual,
  bytesToHex,
  confirmedCustodyStatus,
  custodySecretsReady,
  orderIdForCart,
} from '@/lib/custody';
import { fetchVault, sendConfirmed } from '@/lib/custody-chain';
import { parseCustodyCartBody, withServerCart } from '@/lib/custody-cart';
import { markClosed, writeLocked } from '@/lib/custody-db';
import { decodeLock } from '@/lib/custody-tx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Broadcasts a transaction the buyer already signed, then reads the vault.
 * The row becomes locked only when that account matches. The body has no status.
 */
export async function POST(req: Request): Promise<Response> {
  const gated = await requireHuman(req);
  if (gated) return gated;
  const user = await readSessionUser(req);
  if (!user.ok && user.mismatch) return sessionMismatchResponse(req);
  if (!user.ok) return Response.json({ error: 'sign_in' }, { status: 401 });
  const raw = (await req.json().catch(() => null)) as { transaction?: unknown } | null;
  const parsed = parseCustodyCartBody(raw);
  const transaction = typeof raw?.transaction === 'string' ? raw.transaction : '';
  if (!parsed.ok || !transaction) return Response.json({ error: 'bad_request' }, { status: 400 });
  const programId = process.env.SOLANA_ESCROW_ID?.trim() ?? '';
  const rpcUrl = process.env.SOLANA_RPC_URL?.trim() ?? '';
  const rate = process.env.USDC_ARS_RATE?.trim() ?? '';
  if (!custodySecretsReady({ SOLANA_ESCROW_ID: programId, SOLANA_RPC_URL: rpcUrl, USDC_ARS_RATE: rate })) {
    return Response.json({ error: 'unconfigured' }, { status: 409 });
  }
  let buyer: Uint8Array;
  try {
    buyer = base58Decode(parsed.body.buyer);
  } catch {
    buyer = new Uint8Array();
  }
  if (buyer.length !== 32) return Response.json({ error: 'bad_request' }, { status: 400 });
  const signature = signatureOf(transaction);
  if (!signature) return Response.json({ error: 'bad_request' }, { status: 400 });

  try {
    const { result, snapshot } = await withServerCart(parsed.body.sessionId, parsed.body.snapshot, async (session, cart, print) => {
      const amount = arsCentavosToUsdcBase(cart.total.centavos, rate);
      if (amount === null) return { error: 'amount' as const };
      const orderId = orderIdForCart(cart.cartId);
      const basket = basketHashForCard(print);
      const decoded = decodeLock(transaction, programId);
      if (
        !decoded ||
        !bytesEqual(decoded.signer, buyer) ||
        !bytesEqual(decoded.orderId, orderId) ||
        decoded.amount !== amount ||
        !bytesEqual(decoded.basket, basket)
      ) {
        return { error: 'mismatch' as const };
      }
      try {
        await sendConfirmed(rpcUrl, transaction);
      } catch {
        // A retry after a confirmed send still has to read the vault.
      }
      let matched = false;
      for (let i = 0; i < 8; i += 1) {
        const vault = await fetchVault({ SOLANA_ESCROW_ID: programId, SOLANA_RPC_URL: rpcUrl }, orderId);
        if (confirmedCustodyStatus(vault, { amount, basket, buyer }) === 'locked') {
          matched = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (!matched) return { error: 'unconfirmed' as const };
      await writeLocked({
        cartId: cart.cartId,
        orderIdHex: bytesToHex(orderId),
        basketHex: bytesToHex(basket),
        amount,
        buyer: parsed.body.buyer,
        amountArs: amountArsFromCentavos(cart.total.centavos),
        lockSig: signature,
      });
      const cents = amount / 10_000n;
      // The vault matched. The supermarket step is simulated: no Coto login,
      // delivery, cart, checkout, or payment request. The row leaves `locked`
      // so the 15-minute sweep does not refund, and no close transaction is sent.
      await checkoutStore().set(asSimulatedCotoPurchase({
        settlement: 'solana',
        cartId: cart.cartId,
        orderId: bytesToHex(orderId),
        buyer: user.address,
        amount: amount.toString(),
        amountCents: cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : 0,
        basketHash: bytesToHex(basket),
        arsPerUsd: 0,
        rateSource: 'custody',
        postalCode: session.state.getLocation()?.postalCode,
        city: session.state.getCity(),
        totalDisplay: cart.total.display,
        retailer: 'coto',
        lines: cart.lines
          .filter((line) => line.available && line.quantity > 0)
          .map((line) => ({
            name: line.name,
            skuId: line.skuId,
            quantity: line.quantity,
            lineTotal: line.lineTotal.display,
          })),
        handoffUrl: null,
        createdAt: Date.now(),
        mode: 'mock',
      }));
      await markClosed(cart.cartId, 'locked', 'settled', '');
      return { signature };
    });
    if ('error' in result) return Response.json({ error: result.error }, { status: 409 });
    return Response.json({ ok: true, signature: result.signature, snapshot });
  } catch {
    return Response.json({ error: 'submit' }, { status: 503 });
  }
}

function signatureOf(transaction: string): string {
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(Buffer.from(transaction, 'base64'));
  } catch {
    return '';
  }
  if (bytes[0] !== 1 || bytes.length < 65) return '';
  return base58Encode(bytes.subarray(1, 65));
}
