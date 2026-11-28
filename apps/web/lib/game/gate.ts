/** Public game API. The shopper human gate does not apply here. */

export function isGameApi(pathname: string): boolean {
  return pathname === '/api/game' || pathname.startsWith('/api/game/');
}
