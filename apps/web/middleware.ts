import { NextResponse, type NextRequest } from 'next/server';

import { adminDocumentCsp, decideAdmin } from './lib/admin/gate';
import { GAME_CORS } from './lib/game/cors';
import { GAME_PUBLIC_ORIGIN, isGameOnlyHost, isGamePage, isGamePublicPath } from './lib/game/host';
import { GAME_TITLE } from './lib/game/title';
import { isGameApi } from './lib/game/gate';
import {
  AI_BOT_UA,
  hasBrowserFetchHints,
  HUMAN_COOKIE,
  readCookie,
  resolveHumanGateMode,
  turnstileSecret,
  verifyHumanToken,
} from './lib/human-gate';

/** APIs carry a session, a balance or a payment. Nothing here is reusable. */
const PRIVATE_NO_STORE = { 'cache-control': 'private, no-store' };

function humansOnly(message: string) {
  return NextResponse.json({ error: 'solo_humanos', message }, { status: 403, headers: PRIVATE_NO_STORE });
}

/** One CSP on the admin document. next.config skips its own CSP for this host. */
function withAdminCsp(res: NextResponse): NextResponse {
  res.headers.set('Content-Security-Policy', adminDocumentCsp());
  return res;
}

export async function middleware(req: NextRequest) {
  const admin = await decideAdmin(req);
  if (admin?.handled) {
    if (admin.rewrite) {
      const url = req.nextUrl.clone();
      url.pathname = admin.rewrite;
      return withAdminCsp(NextResponse.rewrite(url));
    }
    if (admin.status === 200 && admin.body === undefined) return NextResponse.next();
    return withAdminCsp(new NextResponse(admin.body ?? null, { status: admin.status, headers: admin.headers }));
  }

  const path = req.nextUrl.pathname;
  // The probe authenticates with its own bearer and answers 404 without it.
  // The smoke script has no Turnstile cookie and no browser hints.
  // Kept inline so this edge middleware does not import node:crypto.
  if (path === '/api/compare/probe' && req.method === 'GET') {
    const res = NextResponse.next();
    res.headers.set('Cache-Control', 'no-store');
    return res;
  }

  // The Worker's own address serves the game and nothing else. The arena reaches
  // the game here because sol.changuito.me challenges every non-browser request.
  if (isGameOnlyHost(req.nextUrl.hostname)) {
    if (path === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
      const card = {
        game: GAME_TITLE,
        manifest: `${GAME_PUBLIC_ORIGIN}/BYTE_GAME.md`,
        start: { method: 'POST', url: `${GAME_PUBLIC_ORIGIN}/api/game/start` },
        play: `${GAME_PUBLIC_ORIGIN}/game`,
      };
      return new NextResponse(req.method === 'HEAD' ? null : JSON.stringify(card), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' },
      });
    }
    if (!isGamePublicPath(path)) {
      return new NextResponse('Not found.', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', ...PRIVATE_NO_STORE },
      });
    }
    // The player page and the spectator page carry no shopper session.
    if (isGamePage(path)) return NextResponse.next();
  }

  // The agent manifest is a public document. Byte Arena fetches it with no browser.
  if (path === '/BYTE_GAME.md' && (req.method === 'GET' || req.method === 'HEAD')) {
    const res = NextResponse.next();
    res.headers.set('cache-control', 'public, max-age=300');
    res.headers.set('content-type', 'text/markdown; charset=utf-8');
    return res;
  }

  // Public minute. No shopper session, open CORS. Every other API stays gated.
  if (isGameApi(path)) {
    if (req.method === 'OPTIONS') return new NextResponse(null, { status: 204, headers: GAME_CORS });
    const res = NextResponse.next();
    for (const [key, value] of Object.entries(GAME_CORS)) res.headers.set(key, value);
    return res;
  }

  const ua = req.headers.get('user-agent') ?? '';
  if (AI_BOT_UA.test(ua)) {
    return new NextResponse('Solo humanos.', {
      status: 403,
      headers: { 'content-type': 'text/plain; charset=utf-8', ...PRIVATE_NO_STORE },
    });
  }

  // Conservative non-browser reject on APIs (keep UI fetch working).
  if (path.startsWith('/api/') && path !== '/api/human') {
    if (!hasBrowserFetchHints(req)) {
      return humansOnly('Changuito es solo para personas.');
    }

    // Early cookie check when enforcing (route handlers re-check).
    const mode = await resolveHumanGateMode(process.env);
    if (mode === 'closed') {
      return humansOnly('Changuito es solo para personas. Completá la verificación.');
    }
    if (mode === 'enforce') {
      const secret = turnstileSecret();
      // Prefer the framework parser. Fall back to the header so a quoted or
      // encoded value still counts. Both have to agree with requireHuman.
      const token =
        req.cookies.get(HUMAN_COOKIE)?.value ||
        readCookie(req.headers.get('cookie'), HUMAN_COOKIE);
      const ok = await verifyHumanToken(token, secret);
      if (!ok) {
        return humansOnly('Changuito es solo para personas. Completá la verificación.');
      }
    }
  }

  const res = NextResponse.next();
  if (path.startsWith('/api/')) res.headers.set('Cache-Control', 'private, no-store');
  return res;
}

export const config = {
  // Skip static assets / next internals; gate pages + APIs for bots.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/).*)'],
};
