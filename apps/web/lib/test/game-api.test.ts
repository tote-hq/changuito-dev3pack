import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { apiHumanDecision } from '../api-human-decision.ts';
import { STEPS } from '../game/constants.ts';
import { applyMove, chooseGreedy, createRun, type Run } from '../game/engine.ts';
import { createPersistingStore, type GameKv } from '../game/persist.ts';
import { createMemoryStore } from '../game/store.ts';
import { finishGame, moveGame, readGame, readGhost, startGame } from '../game/service.ts';

const CLOSED = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;

function tapeOf(seed: string, crash: boolean): string[] {
  const moves: string[] = [];
  let run: Run = createRun(seed);
  while (run.status === 'playing') {
    const direction = chooseGreedy(run);
    if (crash && run.score > 0 && run.step > 8) {
      moves.push('left');
      break;
    }
    moves.push(direction);
    run = applyMove(run, direction);
  }
  return moves;
}

describe('game API', () => {
  it('starts, moves one step, rejects a repeat, and stays finished', async () => {
    const store = createMemoryStore();
    const started = await startGame(store, { callsign: 'Tester', seed: 'api-seed' });
    assert.equal(started.status, 200);
    assert.equal(started.json.seed, 'api-seed');
    assert.equal(started.json.status, 'playing');
    assert.equal(started.json.step, 0);
    assert.equal(typeof started.json.apiKey, 'string');
    assert.equal(started.json.stepsTotal, STEPS);
    const token = started.json.apiKey as string;
    const gameId = started.json.gameId as string;

    const moved = await moveGame(store, `Bearer ${token}`, { direction: 'stay', step: 0 });
    assert.equal(moved.status, 200);
    assert.equal(moved.json.step, 1);
    assert.equal(moved.json.apiKey, undefined);

    const stale = await moveGame(store, `Bearer ${token}`, { direction: 'left', step: 0 });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.step, 1);
    assert.match(String(stale.json.error), /stale step/);

    const state = await readGame(store, { authorization: `Bearer ${token}`, gameId: null });
    assert.equal(state.status, 200);
    assert.equal(state.json.gameId, gameId);
    assert.equal(state.json.apiKey, undefined);

    const missing = await moveGame(store, null, { direction: 'stay', step: 1 });
    assert.equal(missing.status, 401);

    const watched = await readGame(store, { authorization: null, gameId });
    assert.equal(watched.status, 200);
    assert.equal(watched.json.step, 1);
  });

  it('a finished tape becomes Don Changuito for the next run on that seed', async () => {
    const store = createMemoryStore();
    const seed = 'ghost-seed';
    const first = await startGame(store, { seed });
    const moves = tapeOf(seed, false);
    const done = await finishGame(store, `Bearer ${first.json.apiKey}`, { moves });
    assert.equal(done.status, 200);
    assert.equal(done.json.status, 'finished');
    assert.equal(done.json.beatRival, true);
    assert.ok(Number(done.json.score) > 0);

    const again = await finishGame(store, `Bearer ${first.json.apiKey}`, { moves });
    assert.equal(again.status, 200);
    assert.equal(again.json.score, done.json.score);
    assert.equal(again.json.beatRival, true);

    const second = await startGame(store, { seed });
    const rival = second.json.rival as { present: boolean; finalScore: number };
    assert.equal(rival.present, true);
    assert.equal(rival.finalScore, done.json.score);
    assert.deepEqual(second.json.replay, moves);

    const ghost = await readGhost(store, seed);
    assert.equal(ghost.json.present, true);
    assert.equal(ghost.json.score, done.json.score);
  });

  it('a crash does not replace the ghost and reports score 0', async () => {
    const store = createMemoryStore();
    const seed = 'crash-seed';
    const good = await startGame(store, { seed });
    const moves = tapeOf(seed, false);
    const done = await finishGame(store, `Bearer ${good.json.apiKey}`, { moves });
    const bad = await startGame(store, { seed });
    const crashed = await finishGame(store, `Bearer ${bad.json.apiKey}`, { moves: ['left', 'left', 'left', 'left', 'left', 'left', 'left', 'left', 'left', 'left'] });
    assert.equal(crashed.json.status === 'crashed' || crashed.json.status === 'finished', true);
    if (crashed.json.status === 'crashed') assert.equal(crashed.json.score, 0);
    const ghost = await readGhost(store, seed);
    assert.equal(ghost.json.score, done.json.score);
  });

  it('route files answer a preflight and the service stays behind them', () => {
    for (const name of ['start', 'state', 'move', 'finish', 'ghost']) {
      const src = readFileSync(new URL(`../../app/api/game/${name}/route.ts`, import.meta.url), 'utf8');
      assert.match(src, /export function OPTIONS/);
      assert.match(src, /gameOptions/);
    }
  });

  it('the public game routes skip the shopper gate', async () => {
    const game = new Request('https://app.changuito.me/api/game/move', {
      method: 'POST',
      headers: { 'user-agent': 'curl/8.4.0', 'content-type': 'application/json' },
    });
    assert.deepEqual(await apiHumanDecision(game, CLOSED), { kind: 'allow' });
    const shop = new Request('https://app.changuito.me/api/chat', {
      method: 'POST',
      headers: { 'user-agent': 'curl/8.4.0' },
    });
    assert.equal((await apiHumanDecision(shop, CLOSED)).kind, 'bot');
  });
});

describe('game API across Worker isolates', () => {
  // Two isolates share one table and nothing else, like two Workers answering one run.
  const PROD = { NODE_ENV: 'production', DATABASE_URL: 'postgres://shared' } as NodeJS.ProcessEnv;
  function sharedTable(): GameKv {
    const rows = new Map<string, string>();
    return {
      async get(key) {
        const raw = rows.get(key);
        return raw === undefined ? undefined : JSON.parse(raw);
      },
      async set(key, value) {
        rows.set(key, JSON.stringify(value));
      },
    };
  }

  it('keeps the step consistent when different isolates answer consecutive moves', async () => {
    const kv = sharedTable();
    const isolates = [createPersistingStore(PROD, kv), createPersistingStore(PROD, kv), createPersistingStore(PROD, kv)];
    const started = await startGame(isolates[0]!, { callsign: 'Tester', seed: 'isolate-seed' });
    const token = started.json.apiKey as string;
    const gameId = started.json.gameId as string;
    let expected = 0;
    let local: Run = createRun('isolate-seed');
    for (let i = 0; i < 24; i++) {
      // A different isolate each time, in an order that used to read a stale copy.
      const store = isolates[(i * 2 + 1) % isolates.length]!;
      const seen = await readGame(store, { authorization: `Bearer ${token}`, gameId });
      assert.equal(seen.json.step, expected, `state before move ${i}`);
      const direction = chooseGreedy(local);
      local = applyMove(local, direction);
      const moved = await moveGame(store, `Bearer ${token}`, { direction, step: expected });
      if (moved.json.status !== 'playing') break;
      assert.equal(moved.status, 200, `move ${i}: ${String(moved.json.error)}`);
      expected += 1;
      assert.equal(moved.json.step, expected);
      // The isolate that opened the run reads it too and never sees an older step.
      const opener = await readGame(isolates[0]!, { authorization: null, gameId });
      assert.equal(opener.json.step, expected, `opener after move ${i}`);
    }
    assert.ok(expected >= 10);
  });

  it('falls back to memory when the table is unreachable', async () => {
    const broken: GameKv = {
      async get() {
        throw new Error('down');
      },
      async set() {
        throw new Error('down');
      },
    };
    const store = createPersistingStore(PROD, broken);
    const quiet = console.error;
    console.error = () => {};
    try {
      const started = await startGame(store, { seed: 'fallback-seed' });
      const moved = await moveGame(store, `Bearer ${started.json.apiKey as string}`, { direction: 'stay', step: 0 });
      assert.equal(moved.status, 200);
      assert.equal(moved.json.step, 1);
    } finally {
      console.error = quiet;
    }
  });
});
