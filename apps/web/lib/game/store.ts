import type { Direction } from './constants.ts';
import type { Run } from './engine.ts';

export interface GhostTape {
  seed: string;
  score: number;
  moves: Direction[];
  gameId: string;
  /** True for the scripted house rival. Never stored as a ghost. */
  house?: boolean;
}

export interface StoredRun {
  gameId: string;
  apiKey: string;
  seed: string;
  callsign: string;
  /** Ghost frozen when the run opened. Later best tapes do not rewrite this one. */
  rival: GhostTape | null;
  run: Run;
  updatedAt: number;
}

export interface GameStore {
  getById(gameId: string): Promise<StoredRun | undefined>;
  getByKey(apiKey: string): Promise<StoredRun | undefined>;
  save(run: StoredRun): Promise<void>;
  ghost(seed: string): Promise<GhostTape | undefined>;
  saveGhost(ghost: GhostTape): Promise<void>;
}

export function createMemoryStore(): GameStore {
  const runs = new Map<string, StoredRun>();
  const byKey = new Map<string, string>();
  const ghosts = new Map<string, GhostTape>();

  return {
    async getById(gameId) {
      return runs.get(gameId);
    },
    async getByKey(apiKey) {
      const id = byKey.get(apiKey);
      return id ? runs.get(id) : undefined;
    },
    async save(run) {
      runs.delete(run.gameId);
      runs.set(run.gameId, run);
      byKey.set(run.apiKey, run.gameId);
      while (runs.size > 200) {
        const oldest = runs.keys().next().value;
        if (!oldest) break;
        const prev = runs.get(oldest);
        runs.delete(oldest);
        if (prev) byKey.delete(prev.apiKey);
      }
    },
    async ghost(seed) {
      return ghosts.get(seed);
    },
    async saveGhost(ghost) {
      ghosts.set(ghost.seed, ghost);
    },
  };
}
