/**
 * Art for the minute. Paths are the swap point.
 *
 * `player` and `playerIdle` are the composed monkey pushing the official
 * cart. `playerComposed` means the file already includes the cart.
 * `ghost` is the official cart already tinted blue-grey, with no monkey,
 * so the screen does not tint it again.
 * `win` is the celebration pose: the official cart and the monkey, with
 * no sparkles and no seal.
 */

export const GAME_ASSETS = {
  wordmark: '/game/assets/wordmark.png',
  playerIdle: '/game/assets/monito-empuja-carrito-idle.png',
  player: '/game/assets/monito-empuja-carrito.png',
  playerComposed: true,
  ghost: '/game/assets/don-changuito.png',
  ghostNeedsTint: false,
  win: '/game/assets/exito-v2.png',
} as const;
