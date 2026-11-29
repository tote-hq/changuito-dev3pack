/**
 * Submit a finished run to the game API.
 *
 * The finish call is safe to repeat: once a run is closed the API answers 200
 * with the same final state. So a dropped connection, a cold Worker, a database
 * hiccup or a short rate limit is retried a few times before the player is told
 * the run was not saved.
 */
export type FinishOutcome = { ok: true; json: Record<string, unknown> } | { ok: false; json: Record<string, unknown> };

export interface FinishOptions {
  attempts?: number;
  /** Wait before attempt n+1, in ms. Injected so tests do not sleep. */
  wait?: (ms: number) => Promise<void>;
  fetcher?: typeof fetch;
}

const BACKOFF_MS = [400, 1200, 2500];

/** Network errors, 5xx, 429 and a run the store has not shown yet (401) can succeed on a later try. */
export function isRetryable(status: number): boolean {
  return status === 401 || status === 408 || status === 425 || status === 429 || status >= 500;
}

export async function submitRun(
  apiKey: string,
  moves: readonly string[],
  { attempts = 4, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), fetcher = fetch }: FinishOptions = {},
): Promise<FinishOutcome> {
  let last: Record<string, unknown> = {};
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await wait(BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)]);
    try {
      const res = await fetcher('/api/game/finish', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ moves }),
      });
      let json: Record<string, unknown> = {};
      try {
        json = (await res.json()) as Record<string, unknown>;
      } catch {
        json = {};
      }
      if (res.ok) return { ok: true, json };
      last = json;
      if (!isRetryable(res.status)) return { ok: false, json };
    } catch {
      last = {};
    }
  }
  return { ok: false, json: last };
}
