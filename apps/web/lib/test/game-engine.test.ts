import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clampLane, directionDelta, STEPS, type Direction } from '../game/constants.ts';
import { applyMove, chooseGreedy, createRun, replay } from '../game/engine.ts';
import { aisleSeed } from '../game/ids.ts';
import { rowAt, trackIsSolvable, trackOf } from '../game/track.ts';

const SEEDS = ['dia-2026-11-28', 'alpha', 'beta', 'góndola', 'seed-9'];

describe('aisle generation', () => {
  it('is the same aisle for the same seed and a different one otherwise', () => {
    assert.deepEqual(trackOf('alpha'), trackOf('alpha'));
    assert.notDeepEqual(trackOf('alpha'), trackOf('beta'));
  });

  it('always leaves a lane you can reach', () => {
    for (const seed of SEEDS) assert.equal(trackIsSolvable(seed), true, seed);
  });

  it('opens the first rows with no shelf', () => {
    for (let index = 1; index <= 3; index++) {
      const row = rowAt('dia-2026-11-28', index);
      assert.equal(row.lanes.some((cell) => cell.kind === 'obstacle'), false);
    }
  });
});

describe('the minute', () => {
  it('plays the same tape to the same score', () => {
    const moves: Direction[] = [];
    let run = createRun('same-tape');
    while (run.status === 'playing') {
      const direction = chooseGreedy(run);
      moves.push(direction);
      run = applyMove(run, direction);
    }
    assert.equal(run.status, 'finished');
    assert.equal(run.step, STEPS);
    assert.ok(run.score > 0);
    assert.deepEqual(replay('same-tape', moves), run);
    assert.notDeepEqual(replay('other-tape', moves).score, run.score);
  });

  it('a crash after points puts the score back to zero and ends the run', () => {
    let run = createRun('crash-me');
    let crashed = false;
    while (run.status === 'playing') {
      const row = rowAt(run.seed, run.step + 1);
      const bad = (['left', 'stay', 'right'] as const).find((direction) => {
        const delta = directionDelta(direction);
        const lane = clampLane(run.lane + delta);
        if (lane - run.lane !== delta) return false;
        return row.lanes[lane]?.kind === 'obstacle';
      });
      if (bad && run.score > 0) {
        const had = run.score;
        const next = applyMove(run, bad);
        assert.equal(next.status, 'crashed');
        assert.equal(next.score, 0);
        assert.equal(next.gathered, had);
        assert.equal(next.endedBecause, 'crash');
        const again = applyMove(next, 'stay');
        assert.equal(again.step, next.step);
        assert.equal(again.score, 0);
        crashed = true;
        break;
      }
      run = applyMove(run, chooseGreedy(run));
    }
    assert.equal(crashed, true);
  });
});

describe('today aisle', () => {
  it('flips at midnight in Argentina', () => {
    assert.equal(aisleSeed('  custom_seed  '), 'custom_seed');
    assert.equal(aisleSeed(undefined, new Date('2026-11-29T02:30:00.000Z')), 'dia-2026-11-28');
    assert.equal(aisleSeed('bad seed!', new Date('2026-11-29T03:30:00.000Z')), 'dia-2026-11-29');
  });
});
