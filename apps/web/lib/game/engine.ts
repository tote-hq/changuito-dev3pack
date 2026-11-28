import {
  START_LANE,
  STEPS,
  clampLane,
  directionDelta,
  isDirection,
  type Direction,
  type EndedBecause,
  type RunStatus,
} from './constants.ts';
import { rowAt } from './track.ts';

export interface Pickup {
  name: string;
  points: number;
}

export interface Run {
  seed: string;
  step: number;
  lane: number;
  score: number;
  collected: number;
  status: RunStatus;
  endedBecause: EndedBecause;
  moves: Direction[];
  lastPickup: Pickup | null;
  /** Points earned in the run. A crash keeps this and sets score back to 0. */
  gathered: number;
}

export function createRun(seed: string): Run {
  return {
    seed,
    step: 0,
    lane: START_LANE,
    score: 0,
    collected: 0,
    status: 'playing',
    endedBecause: null,
    moves: [],
    lastPickup: null,
    gathered: 0,
  };
}

export function applyMove(run: Run, direction: Direction): Run {
  if (run.status !== 'playing') return run;
  const lane = clampLane(run.lane + directionDelta(direction));
  const step = run.step + 1;
  const cell = rowAt(run.seed, step).lanes[lane]!;
  const moves = run.moves.concat(direction);
  if (cell.kind === 'obstacle') {
    return {
      ...run,
      lane,
      step,
      score: 0,
      status: 'crashed',
      endedBecause: 'crash',
      moves,
      lastPickup: null,
      gathered: run.score,
    };
  }
  const gained = cell.kind === 'product' ? cell.points : 0;
  const done = step >= STEPS;
  return {
    ...run,
    lane,
    step,
    score: run.score + gained,
    collected: run.collected + (gained > 0 ? 1 : 0),
    status: done ? 'finished' : 'playing',
    endedBecause: done ? 'time' : null,
    moves,
    lastPickup: cell.kind === 'product' ? { name: cell.name, points: cell.points } : null,
    gathered: run.score + gained,
  };
}

export function replay(seed: string, moves: readonly Direction[]): Run {
  let run = createRun(seed);
  for (const move of moves) {
    if (run.status !== 'playing') break;
    if (!isDirection(move)) break;
    run = applyMove(run, move);
  }
  return run;
}

/** Prefer a product in a safe lane, otherwise any safe lane. */
export function chooseGreedy(run: Run): Direction {
  if (run.status !== 'playing') return 'stay';
  const row = rowAt(run.seed, run.step + 1);
  const options: Direction[] = ['left', 'stay', 'right'];
  const ranked = options
    .filter((dir) => clampLane(run.lane + directionDelta(dir)) - run.lane === directionDelta(dir))
    .map((dir) => {
      const lane = clampLane(run.lane + directionDelta(dir));
      const cell = row.lanes[lane]!;
      const safety = cell.kind === 'obstacle' ? 0 : 1;
      const points = cell.kind === 'product' ? cell.points : 0;
      return { dir, safety, points };
    });
  ranked.sort((a, b) => b.safety - a.safety || b.points - a.points);
  return ranked[0]?.dir ?? 'stay';
}
