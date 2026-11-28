/**
 * The Coto basket the server prices. A number on the request is not the total.
 */
import type { Cart } from '@changuito/mcp/types';
import type { SessionSnapshot } from '@changuito/mcp/session';

import { cardPrint } from './agent/render-tools.ts';
import { callMcpTool } from './mcp/bridge.ts';
import { withSession, type Session } from './mcp/session.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CustodyCartBody {
  sessionId: string;
  snapshot?: SessionSnapshot;
  buyer: string;
}

export function parseCustodyCartBody(raw: unknown): { ok: true; body: CustodyCartBody } | { ok: false } {
  if (!raw || typeof raw !== 'object') return { ok: false };
  const body = raw as Record<string, unknown>;
  if (typeof body.sessionId !== 'string' || !UUID.test(body.sessionId)) return { ok: false };
  if (typeof body.buyer !== 'string' || body.buyer.length < 32 || body.buyer.length > 50) return { ok: false };
  const snapshot = body.snapshot && typeof body.snapshot === 'object' ? (body.snapshot as SessionSnapshot) : undefined;
  return { ok: true, body: { sessionId: body.sessionId, buyer: body.buyer, ...(snapshot ? { snapshot } : {}) } };
}

export async function withServerCart<T>(
  sessionId: string,
  snapshot: SessionSnapshot | undefined,
  fn: (session: Session, cart: Cart, print: string) => Promise<T>,
): Promise<{ result: T; snapshot: SessionSnapshot }> {
  return withSession(sessionId, snapshot, async (session) => {
    const call = await callMcpTool(session.client, { id: 'custody-cart', name: 'view_cart', input: {} });
    if (call.block.is_error) throw new Error('cart');
    const cart = (call.structured as { cart?: Cart } | undefined)?.cart;
    if (!cart || cart.retailer !== 'coto' || !cart.cartId.startsWith('coto-')) throw new Error('cart');
    return fn(session, cart, cardPrint(cart));
  });
}
