import { gameJson, gameOptions } from '../../../../lib/game/http.ts';
import { sharedGameStore } from '../../../../lib/game/persist.ts';
import { readGhost } from '../../../../lib/game/service.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return gameOptions();
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const result = await readGhost(sharedGameStore(), url.searchParams.get('seed'));
  return gameJson(result.json, result.status);
}
