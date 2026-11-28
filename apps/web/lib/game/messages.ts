/**
 * The framed game tells its parent how the run ended.
 *
 * Posted only to the parent, with the page origin as targetOrigin.
 * No credential is included. The parent must ignore a message whose
 * origin is not this app.
 *
 * `verified` is true only after the server replayed the tape.
 * A prize ask is a separate event so the shop can prefill a sentence.
 * `go-shop` is the result screen's Ir a comprar button: close the game and
 * continue to the cart step.
 */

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

export function postGameMessage(message: GameParentMessage): void {
  if (typeof window === 'undefined') return;
  if (window.parent === window) return;
  window.parent.postMessage(message, window.location.origin);
}

export function isGameParentMessage(value: unknown): value is GameParentMessage {
  if (!value || typeof value !== 'object') return false;
  const row = value as GameParentMessage;
  return row.type === GAME_MESSAGE_TYPE && typeof row.event === 'string' && typeof row.score === 'number';
}
