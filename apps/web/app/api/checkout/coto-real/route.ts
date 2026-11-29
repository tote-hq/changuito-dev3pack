/**
 * Whether this cookie may see Pagar on the current Coto cart.
 * Guests get { allowed: false, reason: 'no_session' }, not a 401.
 * A session with the config flag on is `flag`. Otherwise a signed-in
 * address is `demo`. The allowlist is never returned.
 */
import { demoCotoPay } from '../../../../lib/checkout/coto-guard.ts';
import { cotoPayAllWallets, demoCheckout } from '../../../../lib/config.ts';
import { readSessionUser, sessionMismatchResponse, type SessionUser } from '../../../../lib/session-match.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type CotoRealAllowReason = 'no_session' | 'flag' | 'demo' | 'demo_checkout' | 'denied';

type SessionReader = (req: Request) => Promise<SessionUser>;
type FlagReader = () => Promise<boolean>;

let sessionReader: SessionReader | null = null;
let flagReader: FlagReader | null = null;
let demoReader: FlagReader | null = null;

export function __setCotoRealRouteForTests(next: {
  session?: SessionReader | null;
  flag?: FlagReader | null;
  demo?: FlagReader | null;
}): void {
  if ('session' in next) sessionReader = next.session ?? null;
  if ('flag' in next) flagReader = next.flag ?? null;
  if ('demo' in next) demoReader = next.demo ?? null;
}

export async function GET(req: Request): Promise<Response> {
  const user = sessionReader ? await sessionReader(req) : await readSessionUser(req);
  if (!user.ok && user.mismatch) return sessionMismatchResponse(req);
  if (!user.ok) return Response.json({ allowed: false, reason: 'no_session' });
  if (demoReader ? await demoReader() : await demoCheckout()) {
    return Response.json({ allowed: true, reason: 'demo_checkout', demo: true });
  }
  if (flagReader ? await flagReader() : await cotoPayAllWallets()) {
    return Response.json({ allowed: true, reason: 'flag' });
  }
  if (demoCotoPay(user.address)) return Response.json({ allowed: true, reason: 'demo' });
  return Response.json({ allowed: false, reason: 'denied' });
}
