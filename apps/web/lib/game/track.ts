import { START_LANE, STEPS } from './constants.ts';
import { COLLECTIBLES } from './prizes.ts';
import { hashSeed, mulberry32 } from './prng.ts';

export type Cell =
  | { kind: 'empty' }
  | { kind: 'obstacle' }
  | { kind: 'product'; id: string; name: string; points: number };

export interface Row {
  index: number;
  lanes: [Cell, Cell, Cell];
}

const tracks = new Map<string, Row[]>();

function empty(): Cell {
  return { kind: 'empty' };
}

function build(seed: string): Row[] {
  const rng = mulberry32(hashSeed(seed) || 1);
  const rows: Row[] = [{ index: 0, lanes: [empty(), empty(), empty()] }];
  let reachable = new Set<number>([START_LANE]);

  for (let index = 1; index <= STEPS; index++) {
    const safe = new Set<number>();
    const adjacent = (lane: number) => [...reachable].some((prev) => Math.abs(prev - lane) <= 1);
    if (index <= 3) {
      for (const lane of [0, 1, 2]) if (adjacent(lane)) safe.add(lane);
    } else {
      // Every lane a survivor could be standing in gets a safe step from here.
      // The aisle can still punish a bad swerve, and it cannot trap a careful one.
      for (const prev of reachable) {
        const options = [prev - 1, prev, prev + 1].filter((lane) => lane >= 0 && lane <= 2);
        if (options.some((lane) => safe.has(lane))) continue;
        safe.add(options[Math.floor(rng() * options.length)]!);
      }
      if (rng() < (index < 40 ? 0.7 : 0.35)) {
        for (const lane of [0, 1, 2]) {
          if (adjacent(lane) && rng() < 0.55) safe.add(lane);
        }
      }
    }
    const lanes = [0, 1, 2].map((lane) => {
      if (!safe.has(lane)) return { kind: 'obstacle' as const };
      if (index > 3 && rng() < 0.45) {
        const item = COLLECTIBLES[Math.floor(rng() * COLLECTIBLES.length)]!;
        return { kind: 'product' as const, id: item.id, name: item.name, points: item.points };
      }
      return { kind: 'empty' as const };
    }) as [Cell, Cell, Cell];
    rows.push({ index, lanes });
    const next = new Set<number>();
    lanes.forEach((cell, lane) => {
      if (cell.kind !== 'obstacle') next.add(lane);
    });
    reachable = next;
  }
  return rows;
}

export function trackOf(seed: string): readonly Row[] {
  const hit = tracks.get(seed);
  if (hit) return hit;
  const rows = build(seed);
  tracks.set(seed, rows);
  if (tracks.size > 32) {
    const oldest = tracks.keys().next().value;
    if (oldest) tracks.delete(oldest);
  }
  return rows;
}

export function rowAt(seed: string, index: number): Row {
  return (
    trackOf(seed)[index] ?? {
      index,
      lanes: [empty(), empty(), empty()],
    }
  );
}

/** Every safe lane has a safe step on the next row. A careful run cannot be trapped. */
export function trackIsSolvable(seed: string): boolean {
  let safe = new Set<number>([START_LANE]);
  for (let step = 1; step <= STEPS; step++) {
    const row = rowAt(seed, step);
    const next = new Set<number>();
    for (let lane = 0; lane < 3; lane++) {
      if (row.lanes[lane]?.kind !== 'obstacle') next.add(lane);
    }
    if (next.size === 0) return false;
    for (const prev of safe) {
      const options = [prev - 1, prev, prev + 1].filter((lane) => lane >= 0 && lane <= 2);
      if (!options.some((lane) => next.has(lane))) return false;
    }
    safe = next;
  }
  return true;
}
