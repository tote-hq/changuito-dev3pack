/** Discrete clock. 120 steps of half a second is one minute. */

export const STEP_MS = 500;
export const STEPS = 120;
export const LOOKAHEAD = 6;
export const START_LANE = 1;
export const LANE_COUNT = 3;

/** Configured prizes stay under this. The engine also refuses anything above the hard cap. */
export const PRIZE_LIST_MAX_ARS = 4000;
export const PRIZE_HARD_CAP_ARS = 5000;

export const LANE_NAMES = ['left', 'center', 'right'] as const;
export type LaneName = (typeof LANE_NAMES)[number];
export type Direction = 'left' | 'right' | 'stay';
export type RunStatus = 'playing' | 'finished' | 'crashed';
export type EndedBecause = 'time' | 'crash' | null;

export function laneName(lane: number): LaneName {
  return LANE_NAMES[lane] ?? 'center';
}

export function directionDelta(direction: Direction): number {
  if (direction === 'left') return -1;
  if (direction === 'right') return 1;
  return 0;
}

export function clampLane(lane: number): number {
  if (lane < 0) return 0;
  if (lane > LANE_COUNT - 1) return LANE_COUNT - 1;
  return lane;
}

export function isDirection(value: string): value is Direction {
  return value === 'left' || value === 'right' || value === 'stay';
}
