/**
 * Where the game is reachable by machines.
 *
 * sol.changuito.me sits behind Cloudflare Bot Fight Mode, which challenges any
 * non-browser request (the Free plan cannot exempt a path). The arena's server
 * reads the manifest, probes baseUrl and loads the spectator page with plain
 * HTTP, so it needs a host that is not behind that challenge. The Worker's
 * workers.dev address is one. On that host only the game's public surface is
 * served: everything else, the shop included, answers 404.
 *
 * BYTE_GAME.md and apps/web/public/BYTE_GAME.md are static, so after changing
 * this line run `node scripts/sync-game-manifest.mjs`. A test fails when they
 * disagree.
 */
export const GAME_PUBLIC_ORIGIN = 'https://changuito-sol.changuito.workers.dev';

export function isGameOnlyHost(hostname: string): boolean {
  return hostname.toLowerCase().endsWith('.workers.dev');
}

/** The only paths served on the game only host. The root answers with a JSON card. */
export function isGamePublicPath(pathname: string): boolean {
  return (
    pathname === '/BYTE_GAME.md' ||
    pathname === '/api/game' ||
    pathname.startsWith('/api/game/') ||
    pathname === '/game' ||
    pathname.startsWith('/game/')
  );
}

export function isGamePage(pathname: string): boolean {
  return pathname === '/game' || pathname.startsWith('/game/');
}

/**
 * The pages allowed to frame the game, and so the only origins that may hear
 * from it. security-headers.ts builds frame-ancestors from the same list.
 */
export const GAME_PARENT_ORIGINS = [
  'https://app.bytearena.fun',
  'https://bytearena.fun',
  'https://www.bytearena.fun',
] as const;

/** Set by the middleware on game pages only, read by the root layout for lang. */
export const GAME_SURFACE_HEADER = 'x-chg-game';
