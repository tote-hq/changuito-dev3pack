import { PlayRunner, type InitialGhost } from '../../components/game/Runner';
import { aisleSeed } from '../../lib/game/ids.ts';
import { sharedGameStore } from '../../lib/game/persist.ts';
import { readGhost } from '../../lib/game/service.ts';

export const dynamic = 'force-dynamic';

/**
 * The server knows the day's aisle and whether anyone has finished it, so the
 * first paint already says the right number and the right rival. Leaving it to
 * the browser meant the HTML said one aisle and the page then changed to another.
 */
async function openingGhost(seed: string | undefined): Promise<InitialGhost> {
  const fallback = { seed: aisleSeed(seed), present: false, score: 0 };
  try {
    const result = await readGhost(sharedGameStore(), seed);
    const json = result.json as { seed?: string; present?: boolean; score?: number; house?: boolean };
    return {
      seed: typeof json.seed === 'string' ? json.seed : fallback.seed,
      present: json.present === true,
      score: json.present === true ? Number(json.score ?? 0) : 0,
      house: json.present === true && json.house === true,
    };
  } catch {
    return fallback;
  }
}

export default async function GamePage({
  searchParams,
}: {
  searchParams: Promise<{ seed?: string; embed?: string; host?: string }>;
}) {
  const params = await searchParams;
  const initialGhost = await openingGhost(params.seed);
  return <PlayRunner seed={params.seed} embed={params.embed === '1'} host={params.host} initialGhost={initialGhost} />;
}
