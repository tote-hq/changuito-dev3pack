import { kvGet, kvSet } from '../kv.ts';
import { createMemoryStore, type GameStore, type GhostTape, type StoredRun } from './store.ts';

const RUN_TTL = 60 * 60 * 6;
const GHOST_TTL = 60 * 60 * 24 * 30;

/** Production with a database. Tests and a fresh clone stay on memory. */
export function gamePersistEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production' && Boolean(env.DATABASE_URL?.trim()) && env.GAME_STORE !== 'memory';
}

function isStoredRun(value: unknown): value is StoredRun {
  if (!value || typeof value !== 'object') return false;
  const row = value as StoredRun;
  return typeof row.gameId === 'string' && typeof row.apiKey === 'string' && typeof row.seed === 'string' && !!row.run && Array.isArray(row.run.moves);
}

function isGhost(value: unknown): value is GhostTape {
  if (!value || typeof value !== 'object') return false;
  const row = value as GhostTape;
  return typeof row.seed === 'string' && typeof row.score === 'number' && Array.isArray(row.moves);
}

export function createPersistingStore(env: NodeJS.ProcessEnv = process.env): GameStore {
  const memory = createMemoryStore();
  const on = () => gamePersistEnabled(env);

  return {
    async getById(id) {
      const hit = await memory.getById(id);
      if (hit || !on()) return hit;
      try {
        const row = await kvGet(`game:run:${id}`);
        if (!isStoredRun(row)) return undefined;
        await memory.save(row);
        return row;
      } catch (error) {
        console.error('[game] read run failed:', error);
        return undefined;
      }
    },
    async getByKey(apiKey) {
      const hit = await memory.getByKey(apiKey);
      if (hit || !on()) return hit;
      try {
        const id = await kvGet(`game:key:${apiKey}`);
        if (typeof id !== 'string') return undefined;
        return this.getById(id);
      } catch (error) {
        console.error('[game] read key failed:', error);
        return undefined;
      }
    },
    async save(run) {
      await memory.save(run);
      if (!on()) return;
      try {
        await kvSet(`game:run:${run.gameId}`, run, RUN_TTL);
        await kvSet(`game:key:${run.apiKey}`, run.gameId, RUN_TTL);
      } catch (error) {
        console.error('[game] save run failed:', error);
      }
    },
    async ghost(seed) {
      const hit = await memory.ghost(seed);
      if (hit || !on()) return hit;
      try {
        const row = await kvGet(`game:ghost:${seed}`);
        if (!isGhost(row)) return undefined;
        await memory.saveGhost(row);
        return row;
      } catch (error) {
        console.error('[game] read ghost failed:', error);
        return undefined;
      }
    },
    async saveGhost(ghost) {
      await memory.saveGhost(ghost);
      if (!on()) return;
      try {
        await kvSet(`game:ghost:${ghost.seed}`, ghost, GHOST_TTL);
      } catch (error) {
        console.error('[game] save ghost failed:', error);
      }
    },
  };
}

let shared: GameStore | undefined;

export function sharedGameStore(): GameStore {
  if (!shared) shared = createPersistingStore();
  return shared;
}
