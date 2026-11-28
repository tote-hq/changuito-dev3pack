import type { Cart } from '@changuito/mcp/types';
import type { SessionSnapshot } from '@changuito/mcp/session';

import { admitCotoRequest } from '@/lib/checkout/coto-admit';
import { autoRenderCart, emptyCache } from '@/lib/agent/render-tools';
import { reissueRefundedCart } from '@/lib/custody-db';
import { requireHuman } from '@/lib/human-gate';
import { callMcpTool } from '@/lib/mcp/bridge';
import { withSession } from '@/lib/mcp/session';
import { readSessionUser, sessionMismatchResponse } from '@/lib/session-match';
import type { UiEvent } from '@/lib/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * After a refund, the live Coto basket gets a new id. The old card stays.
 * This does not set a custody status.
 */
export async function POST(req: Request): Promise<Response> {
  const gated = await requireHuman(req);
  if (gated) return gated;
  const user = await readSessionUser(req);
  if (!user.ok && user.mismatch) return sessionMismatchResponse(req);
  if (!user.ok) return Response.json({ ok: false, error: 'sign_in' }, { status: 401 });
  const raw = (await req.json().catch(() => null)) as { sessionId?: unknown; snapshot?: unknown } | null;
  if (!raw || typeof raw.sessionId !== 'string' || !UUID.test(raw.sessionId)) {
    return Response.json({ ok: false, error: 'bad_request' }, { status: 400 });
  }
  const snapshot = raw.snapshot && typeof raw.snapshot === 'object' ? (raw.snapshot as SessionSnapshot) : undefined;
  try {
    const { result, snapshot: next } = await withSession(raw.sessionId, snapshot, async (session) => {
      const issued = await reissueRefundedCart(session.state);
      if (!issued) return { event: null as Extract<UiEvent, { t: 'cart' }> | null };
      const call = await callMcpTool(session.client, { id: 'reissue-view', name: 'view_cart', input: {} });
      if (call.block.is_error) return { event: null };
      const cart = (call.structured as { cart?: Cart } | undefined)?.cart;
      if (!cart) return { event: null };
      const cache = emptyCache();
      cache.cart = cart;
      cache.cotoPay = await admitCotoRequest(user.address);
      let event: Extract<UiEvent, { t: 'cart' }> | null = null;
      autoRenderCart(cache, (emitted) => {
        if (emitted.t === 'cart') event = emitted;
      });
      return { event };
    });
    return Response.json({ ok: true, event: result.event, snapshot: next });
  } catch {
    return Response.json({ ok: false, error: 'reissue' }, { status: 503 });
  }
}
