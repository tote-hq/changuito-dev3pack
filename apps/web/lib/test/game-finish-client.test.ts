import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isRetryable, submitRun } from '../game/finish-client.ts';

const noWait = async () => {};

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('submitRun', () => {
  it('returns the official state on the first try', async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls += 1;
      return reply(200, { status: 'finished', score: 646 });
    }) as typeof fetch;
    const out = await submitRun('k', ['stay'], { fetcher, wait: noWait });
    assert.equal(out.ok, true);
    assert.equal(calls, 1);
  });

  it('retries a dropped connection and a server error, then saves', async () => {
    let calls = 0;
    const waits: number[] = [];
    const fetcher = (async () => {
      calls += 1;
      if (calls === 1) throw new TypeError('network down');
      if (calls === 2) return reply(503, { error: 'busy' });
      return reply(200, { status: 'finished', score: 10 });
    }) as typeof fetch;
    const out = await submitRun('k', ['stay'], { fetcher, wait: async (ms) => void waits.push(ms) });
    assert.equal(out.ok, true);
    assert.equal(calls, 3);
    assert.equal(waits.length, 2);
  });

  it('retries a rate limit and a run the store has not shown yet', async () => {
    const statuses = [429, 401, 200];
    const fetcher = (async () => {
      const status = statuses.shift() ?? 200;
      return reply(status, status === 200 ? { status: 'finished' } : { error: 'x' });
    }) as typeof fetch;
    const out = await submitRun('k', ['stay'], { fetcher, wait: noWait });
    assert.equal(out.ok, true);
  });

  it('gives up after the attempts and does not retry a bad request', async () => {
    let calls = 0;
    const down = (async () => {
      calls += 1;
      return reply(500, { error: 'down' });
    }) as typeof fetch;
    const failed = await submitRun('k', ['stay'], { fetcher: down, wait: noWait, attempts: 3 });
    assert.equal(failed.ok, false);
    assert.equal(calls, 3);

    calls = 0;
    const bad = (async () => {
      calls += 1;
      return reply(400, { error: 'moves' });
    }) as typeof fetch;
    const refused = await submitRun('k', ['stay'], { fetcher: bad, wait: noWait });
    assert.equal(refused.ok, false);
    assert.equal(calls, 1);
  });

  it('sends the bearer key and the tape', async () => {
    let seen: RequestInit | undefined;
    const fetcher = (async (_url: unknown, init?: RequestInit) => {
      seen = init;
      return reply(200, {});
    }) as typeof fetch;
    await submitRun('abc', ['left', 'right'], { fetcher, wait: noWait });
    assert.equal((seen?.headers as Record<string, string>).authorization, 'Bearer abc');
    assert.equal(seen?.body, JSON.stringify({ moves: ['left', 'right'] }));
  });

  it('classifies retryable statuses', () => {
    for (const s of [401, 408, 425, 429, 500, 502, 503]) assert.equal(isRetryable(s), true);
    for (const s of [400, 403, 404, 409, 413]) assert.equal(isRetryable(s), false);
  });
});
