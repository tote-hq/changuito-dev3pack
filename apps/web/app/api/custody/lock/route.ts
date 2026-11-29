import { base58Decode } from '@/lib/funding-link';
import { requireHuman } from '@/lib/human-gate';
import { readSessionUser, sessionMismatchResponse } from '@/lib/session-match';
import { chainFlags } from '@/lib/config';
import {
  arsCentavosToUsdcBase,
  basketHashForCard,
  custodySecretsReady,
  orderIdForCart,
  selectedChain,
} from '@/lib/custody';
import { statusForCart } from '@/lib/custody-db';
import { parseCustodyCartBody, withServerCart } from '@/lib/custody-cart';
import { buildLockTransaction } from '@/lib/custody-tx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Builds an unsigned v0 lock from the browser's blockhash. It does not broadcast and it does not set a status. */
export async function POST(req: Request): Promise<Response> {
  const gated = await requireHuman(req);
  if (gated) return gated;
  const user = await readSessionUser(req);
  if (!user.ok && user.mismatch) return sessionMismatchResponse(req);
  if (!user.ok) return Response.json({ error: 'sign_in' }, { status: 401 });
  const raw = await req.json().catch(() => null);
  const parsed = parseCustodyCartBody(raw);
  if (!parsed.ok) return Response.json({ error: 'bad_request' }, { status: 400 });
  const recent = blockhashBytes(raw);
  if (!recent) return Response.json({ error: 'bad_request' }, { status: 400 });
  const programId = process.env.SOLANA_ESCROW_ID?.trim() ?? '';
  const rpcUrl = process.env.SOLANA_RPC_URL?.trim() ?? '';
  const rate = process.env.USDC_ARS_RATE?.trim() ?? '';
  if (!custodySecretsReady({ SOLANA_ESCROW_ID: programId, SOLANA_RPC_URL: rpcUrl, USDC_ARS_RATE: rate })) {
    return Response.json({ error: 'unconfigured' }, { status: 409 });
  }
  const chain = selectedChain(await chainFlags(), null);
  if (chain !== 'solana') return Response.json({ error: 'network' }, { status: 409 });
  try {
    const { result } = await withServerCart(parsed.body.sessionId, parsed.body.snapshot, async (_session, cart, print) => {
      const status = await statusForCart(cart.cartId);
      if (status) return { error: 'unavailable' as const };
      const amount = arsCentavosToUsdcBase(cart.total.centavos, rate);
      if (amount === null) return { error: 'amount' as const };
      const built = buildLockTransaction({
        programId,
        buyer: parsed.body.buyer,
        orderId: orderIdForCart(cart.cartId),
        amount,
        basket: basketHashForCard(print),
        recentBlockhash: recent,
      });
      return { transaction: built.transaction };
    });
    if ('error' in result) return Response.json({ error: result.error }, { status: 409 });
    return Response.json({ transaction: result.transaction });
  } catch {
    return Response.json({ error: 'cart' }, { status: 503 });
  }
}

function blockhashBytes(raw: unknown): Uint8Array | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = (raw as { recentBlockhash?: unknown }).recentBlockhash;
  if (typeof value !== 'string' || value.length === 0) return null;
  try {
    const bytes = base58Decode(value);
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}
