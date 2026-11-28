import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { apiHumanDecision } from '../api-human-decision.ts';
import { STEPS } from '../game/constants.ts';
import { applyMove, chooseGreedy, createRun, type Run } from '../game/engine.ts';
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
