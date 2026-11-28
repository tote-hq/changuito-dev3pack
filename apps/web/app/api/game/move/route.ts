import { gameJson, gameOptions, readBody } from '../../../../lib/game/http.ts';
import { sharedGameStore } from '../../../../lib/game/persist.ts';
import { moveGame } from '../../../../lib/game/service.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return gameOptions();
}

export async function POST(req: Request) {
  const result = await moveGame(sharedGameStore(), req.headers.get('authorization'), await readBody(req));
  return gameJson(result.json, result.status);
}
