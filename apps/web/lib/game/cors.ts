/** Open CORS for the public game API only. */

export const GAME_CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, accept',
  'access-control-max-age': '86400',
  'cache-control': 'no-store',
};
