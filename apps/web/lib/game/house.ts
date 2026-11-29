/**
 * The house rival: a scripted run for an aisle nobody has finished.
 *
 * It is made from the seed alone, so every server instance builds the same
 * tape. It is never saved, never crowned, and never counted as a player run.
 * The first real finished run on the aisle replaces it. It always finishes the
 * aisle, because it only steps into safe lanes, and it takes a product only
 * some of the time, so a careful player can beat it.
 */

import { clampLane, directionDelta, STEPS, type Direction } from './constants.ts';
import { applyMove, createRun, type Run } from './engine.ts';
import { hashSeed, mulberry32 } from './prng.ts';
import type { GhostTape } from './store.ts';
import { rowAt } from './track.ts';

export const HOUSE_GAME_ID = 'house';
export const HOUSE_RIVAL_LABEL = 'House rival';
/** The share of reachable products the house goes for. */
const GRAB_RATE = 0.25;

const OPTIONS: readonly Direction[] = ['stay', 'left', 'right'];

function houseMove(run: Run, roll: () => number): Direction {
  const row = rowAt(run.seed, run.step + 1);
  const safe = OPTIONS.filter((dir) => {
    const lane = clampLane(run.lane + directionDelta(dir));
    // A move into a wall is a stay in disguise, so it is not offered twice.
    return lane - run.lane === directionDelta(dir) && row.lanes[lane]!.kind !== 'obstacle';
  });
  if (safe.length === 0) return 'stay';
  const products = safe.filter((dir) => row.lanes[clampLane(run.lane + directionDelta(dir))]!.kind === 'product');
  const bite = roll();
  if (products.length > 0 && bite < GRAB_RATE) return products[0]!;
  const plain = safe.filter((dir) => !products.includes(dir));
  return (plain[0] ?? safe[0])!;
}

export function houseTape(seed: string): GhostTape {
  const roll = mulberry32(hashSeed(`${seed}:house`) || 1);
  let run = createRun(seed);
  for (let i = 0; i < STEPS && run.status === 'playing'; i++) {
    run = applyMove(run, houseMove(run, roll));
  }
  return { seed, score: run.score, moves: run.moves.slice(), gameId: HOUSE_GAME_ID, house: true };
}
