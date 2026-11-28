import { gameJson, gameOptions } from '../../../../lib/game/http.ts';
import { sharedGameStore } from '../../../../lib/game/persist.ts';
import { readGame } from '../../../../lib/game/service.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return gameOptions();
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const result = await readGame(sharedGameStore(), {
    authorization: req.headers.get('authorization'),
    gameId: url.searchParams.get('gameId'),
  });
  return gameJson(result.json, result.status);
}
