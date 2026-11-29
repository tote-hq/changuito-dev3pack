import { STEPS, isDirection, type Direction } from './constants.ts';
import { applyMove, createRun, replay, type Run } from './engine.ts';
import { HOUSE_RIVAL_LABEL, houseTape } from './house.ts';
import { aisleSeed, bearer, cleanCallsign, newId } from './ids.ts';
import { createMemoryStore, type GameStore, type GhostTape, type StoredRun } from './store.ts';
import { directionsOf, toStateJson } from './view.ts';

export interface GameResult {
  status: number;
  json: Record<string, unknown>;
}

function asRecord(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

function readStep(value: unknown): number | undefined | null {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

async function stateOf(stored: StoredRun, apiKey?: string): Promise<Record<string, unknown>> {
  return toStateJson(
    stored.run,
    stored.rival ?? null,
    { gameId: stored.gameId, seed: stored.seed },
    apiKey ? { apiKey } : undefined,
  );
}

/** The best real finished run on the aisle, else the scripted house run. */
async function rivalFor(store: GameStore, seed: string): Promise<GhostTape> {
  return (await store.ghost(seed)) ?? houseTape(seed);
}

async function crown(store: GameStore, stored: StoredRun): Promise<void> {
  if (stored.run.status !== 'finished') return;
  const current = await store.ghost(stored.seed);
  if (current && current.score >= stored.run.score) return;
  const tape: GhostTape = {
    seed: stored.seed,
    score: stored.run.score,
    moves: stored.run.moves.slice(),
    gameId: stored.gameId,
  };
  await store.saveGhost(tape);
}

export async function startGame(store: GameStore, body: unknown, now = new Date()): Promise<GameResult> {
  const data = asRecord(body);
  const seed = aisleSeed(data.seed, now);
  const rival = await rivalFor(store, seed);
  const stored: StoredRun = {
    gameId: newId('g_'),
    apiKey: newId(''),
    seed,
    callsign: cleanCallsign(data.callsign),
    rival: rival ?? null,
    run: createRun(seed),
    updatedAt: Date.now(),
  };
  await store.save(stored);
  return { status: 200, json: await stateOf(stored, stored.apiKey) };
}

export async function readGame(
  store: GameStore,
  input: { authorization: string | null; gameId: string | null },
): Promise<GameResult> {
  const token = bearer(input.authorization);
  const gameId = input.gameId?.trim() || null;
  if (token) {
    const stored = await store.getByKey(token);
    if (!stored) return { status: 401, json: { error: 'unknown run. The bearer token does not match a game.' } };
    if (gameId && stored.gameId !== gameId) {
      return { status: 401, json: { error: 'the bearer token and gameId belong to different runs.' } };
    }
    return { status: 200, json: await stateOf(stored) };
  }
  if (!gameId) return { status: 400, json: { error: 'send a bearer token or a gameId.' } };
  const stored = await store.getById(gameId);
  if (!stored) return { status: 404, json: { error: 'no run with that id.' } };
  return { status: 200, json: await stateOf(stored) };
}

export async function moveGame(store: GameStore, authorization: string | null, body: unknown): Promise<GameResult> {
  const token = bearer(authorization);
  if (!token) {
    return { status: 401, json: { error: 'missing bearer token. Start a run and send Authorization: Bearer the apiKey.' } };
  }
  const stored = await store.getByKey(token);
  if (!stored) return { status: 401, json: { error: 'unknown run. The bearer token does not match a game.' } };
  const data = asRecord(body);
  const direction = data.direction;
  if (typeof direction !== 'string' || !isDirection(direction)) {
    return { status: 400, json: { error: 'direction must be left, right, or stay.', ...(await stateOf(stored)) } };
  }
  const step = readStep(data.step);
  if (step === null) {
    return {
      status: 400,
      json: { error: 'step must be a whole number, the step shown in the state.', ...(await stateOf(stored)) },
    };
  }
  if (stored.run.status !== 'playing') {
    return { status: 200, json: { error: 'the run is over.', ...(await stateOf(stored)) } };
  }
  if (step !== undefined && step !== stored.run.step) {
    return {
      status: 409,
      json: {
        error: `stale step: this run is on step ${stored.run.step} and this move says ${step}. The move was not applied.`,
        ...(await stateOf(stored)),
      },
    };
  }
  const next: Run = applyMove(stored.run, direction);
  const updated: StoredRun = { ...stored, run: next, updatedAt: Date.now() };
  await store.save(updated);
  await crown(store, updated);
  return { status: 200, json: await stateOf(updated) };
}

export async function finishGame(store: GameStore, authorization: string | null, body: unknown): Promise<GameResult> {
  const token = bearer(authorization);
  if (!token) {
    return { status: 401, json: { error: 'missing bearer token. Start a run and send Authorization: Bearer the apiKey.' } };
  }
  const stored = await store.getByKey(token);
  if (!stored) return { status: 401, json: { error: 'unknown run. The bearer token does not match a game.' } };
  if (stored.run.status !== 'playing') return { status: 200, json: await stateOf(stored) };
  if (stored.run.step !== 0) {
    return {
      status: 409,
      json: { error: 'this run already advanced one step at a time. Keep calling move.', ...(await stateOf(stored)) },
    };
  }
  const data = asRecord(body);
  if (!Array.isArray(data.moves) || data.moves.length === 0 || data.moves.length > STEPS) {
    return { status: 400, json: { error: `moves must be 1 to ${STEPS} values: left, right, or stay.` } };
  }
  const tape = directionsOf(data.moves.map((move) => String(move)));
  if (!tape) return { status: 400, json: { error: 'moves must be left, right, or stay.' } };
  const updated: StoredRun = { ...stored, run: replay(stored.seed, tape as Direction[]), updatedAt: Date.now() };
  await store.save(updated);
  await crown(store, updated);
  return { status: 200, json: await stateOf(updated) };
}

export async function readGhost(store: GameStore, seedInput: unknown, now = new Date()): Promise<GameResult> {
  const seed = aisleSeed(seedInput, now);
  const ghost = await rivalFor(store, seed);
  if (ghost.house === true) {
    return {
      status: 200,
      json: { seed, present: true, house: true, label: HOUSE_RIVAL_LABEL, score: ghost.score, moves: ghost.moves, gameId: ghost.gameId },
    };
  }
  return {
    status: 200,
    json: { seed, present: true, house: false, score: ghost.score, moves: ghost.moves, gameId: ghost.gameId },
  };
}

export { createMemoryStore };
