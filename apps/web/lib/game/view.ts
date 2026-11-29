import {
  LOOKAHEAD,
  STEPS,
  STEP_MS,
  laneName,
  type Direction,
  type RunStatus,
} from './constants.ts';
import { replay, type Run } from './engine.ts';
import { HOUSE_RIVAL_LABEL } from './house.ts';
import { nextPrize, prizeFor, type Prize } from './prizes.ts';
import type { GhostTape } from './store.ts';
import { rowAt } from './track.ts';

export interface PublicPrize {
  id: string;
  name: string;
  sku: string;
  priceArs: number;
  points: number;
}

function publicPrize(prize: Prize): PublicPrize {
  return {
    id: prize.id,
    name: prize.name,
    sku: prize.sku,
    priceArs: prize.priceArs,
    points: prize.points,
  };
}

export function hintFor(run: Run): string {
  if (run.status === 'crashed') return 'Crashed. Score is 0. The run is over.';
  if (run.status === 'finished') return `Minute complete. Score ${run.score}.`;
  const cell = rowAt(run.seed, run.step + 1).lanes[run.lane];
  if (!cell || cell.kind === 'empty') return 'Your lane is empty on the next step.';
  if (cell.kind === 'obstacle') return 'Shelf in your lane on the next step. Move.';
  return `${cell.name} is in your lane on the next step, worth ${cell.points} points.`;
}

function aheadOf(run: Run): { distance: number; lanes: { lane: number; laneName: string; kind: string; name?: string; points?: number }[] }[] {
  const rows: { distance: number; lanes: { lane: number; laneName: string; kind: string; name?: string; points?: number }[] }[] = [];
  if (run.status !== 'playing') return rows;
  for (let distance = 1; distance <= LOOKAHEAD; distance++) {
    const index = run.step + distance;
    if (index > STEPS) break;
    const row = rowAt(run.seed, index);
    rows.push({
      distance,
      lanes: row.lanes.map((cell, lane) => ({
        lane,
        laneName: laneName(lane),
        kind: cell.kind,
        ...(cell.kind === 'product' ? { name: cell.name, points: cell.points } : {}),
        ...(cell.kind === 'obstacle' ? { name: 'shelf' } : {}),
      })),
    });
  }
  return rows;
}

function landed(run: Run) {
  if (run.step === 0) return null;
  const cell = rowAt(run.seed, run.step).lanes[run.lane];
  if (!cell) return null;
  if (cell.kind === 'product') return { kind: cell.kind, name: cell.name, points: cell.points };
  if (cell.kind === 'obstacle') return { kind: cell.kind, name: 'shelf' };
  return { kind: cell.kind };
}

function rivalView(seed: string, tape: GhostTape | null, step: number) {
  if (!tape || tape.seed !== seed || tape.moves.length === 0) {
    return {
      name: 'Don Changuito',
      present: false,
      lane: null,
      laneName: null,
      score: 0,
      finalScore: 0,
      status: 'absent' as const,
      house: false,
    };
  }
  const now = replay(seed, tape.moves.slice(0, step));
  const final = replay(seed, tape.moves);
  const status: RunStatus | 'absent' = now.status;
  return {
    name: 'Don Changuito',
    present: true,
    lane: now.lane,
    laneName: laneName(now.lane),
    score: now.score,
    finalScore: final.score,
    status,
    house: tape.house === true,
    ...(tape.house === true ? { label: HOUSE_RIVAL_LABEL } : {}),
  };
}

export function toStateJson(
  run: Run,
  tape: GhostTape | null,
  meta: { gameId: string; seed: string },
  options?: { apiKey?: string },
): Record<string, unknown> {
  const rival = rivalView(run.seed, tape, run.step);
  const final = tape && tape.seed === run.seed && tape.moves.length > 0 ? replay(run.seed, tape.moves) : null;
  const beatRival = run.status === 'finished' && (final ? run.score > final.score : true);
  const unlocked = prizeFor(run.score);
  const next = nextPrize(run.score);
  const json: Record<string, unknown> = {
    status: run.status,
    gameId: meta.gameId,
    seed: meta.seed,
    step: run.step,
    stepsTotal: STEPS,
    stepMs: STEP_MS,
    secondsLeft: ((STEPS - run.step) * STEP_MS) / 1000,
    lane: run.lane,
    laneName: laneName(run.lane),
    score: run.score,
    gathered: run.gathered,
    collected: run.collected,
    canMove: run.status === 'playing',
    legalDirections: run.status === 'playing' ? ['left', 'right', 'stay'] : [],
    ahead: aheadOf(run),
    landed: landed(run),
    lastPickup: run.lastPickup,
    rival,
    you: { lane: run.lane, score: run.score, status: run.status },
    beatRival: run.status === 'finished' ? beatRival : false,
    prize: {
      unlocked: unlocked ? publicPrize(unlocked) : null,
      next: next
        ? { id: next.id, name: next.name, points: next.points, pointsToGo: next.points - run.score }
        : null,
    },
    hint: hintFor(run),
    endedBecause: run.endedBecause,
  };
  if (options?.apiKey) {
    json.apiKey = options.apiKey;
    json.replay = tape?.moves ?? [];
  }
  return json;
}

export function directionsOf(moves: readonly string[]): Direction[] | null {
  const tape: Direction[] = [];
  for (const move of moves) {
    if (move !== 'left' && move !== 'right' && move !== 'stay') return null;
    tape.push(move);
  }
  return tape;
}
