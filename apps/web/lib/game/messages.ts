/**
 * The framed game tells its parent how the run ended.
 *
 * Posted only to the parent. The target is the parent's own origin: the shop
 * when it frames the game, or one of the arena origins the headers allow. A
 * browser drops a message whose targetOrigin does not match the parent, so
 * listing the allowed origins reaches only the page that really framed us.
 * No credential is included. The parent must check event.origin.
 *
 * `verified` is true only after the server replayed the tape.
 * A prize ask is a separate event so the shop can prefill a sentence.
 * `go-shop` is the result screen's Ir a comprar button: close the game and
 * continue to the cart step.
 */

import { GAME_PARENT_ORIGINS } from './host.ts';

export const GAME_MESSAGE_TYPE = 'changuito:game';
export const GAME_ASK_EVENT = 'changuito-game-ask';
/** Armar carrito opens the minute first. The detail is the cart sentence. */
export const GAME_BEFORE_CART_EVENT = 'changuito-game-before-cart';
/** The minute closed. `text` is the cart sentence, with the prize when they won. */
export const GAME_CART_READY_EVENT = 'changuito-game-cart-ready';

export interface GamePrizeMessage {
  id: string;
  name: string;
  sku: string;
  priceArs: number;
  points: number;
}

export interface GameParentMessage {
  type: typeof GAME_MESSAGE_TYPE;
  event: 'ready' | 'finished' | 'crashed' | 'ask' | 'close' | 'go-shop';
  verified: boolean;
  gameId: string;
  seed: string;
  score: number;
  status: 'playing' | 'finished' | 'crashed';
  prize: GamePrizeMessage | null;
}

function originOf(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Where a message for the parent may go. The page's own origin always counts
 * (the shop frames the game on the same origin). Of the other origins only the
 * arena's count: the parent that referred us when the browser says so, else
 * every allowed one, because a target that is not the parent receives nothing.
 */
export function parentTargets(input: { own: string; referrer?: string | null; ancestors?: readonly string[] }): string[] {
  const allowed: readonly string[] = GAME_PARENT_ORIGINS;
  const known = [originOf(input.referrer), ...(input.ancestors ?? []).map(originOf)].filter(
    (origin): origin is string => origin !== null,
  );
  const named = Array.from(new Set(known.filter((origin) => allowed.includes(origin))));
  const targets = new Set<string>([input.own]);
  if (known.length > 0 && named.length === 0) return Array.from(targets);
  for (const origin of named.length > 0 ? named : allowed) targets.add(origin);
  return Array.from(targets);
}

export function postGameMessage(message: GameParentMessage): void {
  if (typeof window === 'undefined') return;
  if (window.parent === window) return;
  const ancestors = Array.from(window.location.ancestorOrigins ?? []);
  for (const target of parentTargets({ own: window.location.origin, referrer: document.referrer, ancestors })) {
    try {
      window.parent.postMessage(message, target);
    } catch {
      // A target the browser refuses is skipped; the others still go.
    }
  }
}

export function isGameParentMessage(value: unknown): value is GameParentMessage {
  if (!value || typeof value !== 'object') return false;
  const row = value as GameParentMessage;
  return row.type === GAME_MESSAGE_TYPE && typeof row.event === 'string' && typeof row.score === 'number';
}
