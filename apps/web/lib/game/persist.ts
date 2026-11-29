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

export interface GameKv {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
}

const databaseKv: GameKv = { get: kvGet, set: kvSet };

/**
 * One Worker isolate keeps a small memory copy, but with a database the table is
 * the truth. A run read from memory alone goes stale the moment another isolate
 * answers the next move: the first isolate still says step 0 while the run is on
 * step 6, so a correct move came back 409 and the state seemed to walk backward.
 * With a database every read asks the table first, and memory only stands in when
 * the table has nothing or cannot be reached.
 */
export function createPersistingStore(env: NodeJS.ProcessEnv = process.env, kv: GameKv = databaseKv): GameStore {
  const memory = createMemoryStore();
  const on = () => gamePersistEnabled(env);

  return {
    async getById(id) {
      if (!on()) return memory.getById(id);
      try {
        const row = await kv.get(`game:run:${id}`);
        if (isStoredRun(row)) {
          await memory.save(row);
          return row;
        }
      } catch (error) {
        console.error('[game] read run failed:', error);
      }
      return memory.getById(id);
    },
    async getByKey(apiKey) {
      if (!on()) return memory.getByKey(apiKey);
      try {
        const id = await kv.get(`game:key:${apiKey}`);
        if (typeof id === 'string') {
          const row = await this.getById(id);
          if (row) return row;
        }
      } catch (error) {
        console.error('[game] read key failed:', error);
      }
      return memory.getByKey(apiKey);
    },
    async save(run) {
      await memory.save(run);
      if (!on()) return;
      try {
        await kv.set(`game:run:${run.gameId}`, run, RUN_TTL);
        await kv.set(`game:key:${run.apiKey}`, run.gameId, RUN_TTL);
      } catch (error) {
        console.error('[game] save run failed:', error);
      }
    },
    async ghost(seed) {
      if (!on()) return memory.ghost(seed);
      try {
        const row = await kv.get(`game:ghost:${seed}`);
        if (isGhost(row)) {
          await memory.saveGhost(row);
          return row;
        }
      } catch (error) {
        console.error('[game] read ghost failed:', error);
      }
      return memory.ghost(seed);
    },
    async saveGhost(ghost) {
      await memory.saveGhost(ghost);
      if (!on()) return;
      try {
        await kv.set(`game:ghost:${ghost.seed}`, ghost, GHOST_TTL);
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
