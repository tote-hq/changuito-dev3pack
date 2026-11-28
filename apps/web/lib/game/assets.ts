/**
 * Swappable art for the aisle.
 *
 * The official mascot files are copied as-is. Do not edit their pixels.
 * `player` is the monkey. It is drawn beside the official cart until
 * `playerComposed` is true, which is the switch for the final
 * monkey-pushing-mascot PNG (that file already includes the cart).
 *
 * `ghost` is the same cart shape, with no monkey. While `ghostNeedsTint`
 * is true the screen paints it semi-transparent blue-grey. Drop a
 * precolored file on this path and set the flag to false.
 *
 * `win` is the slot for the celebration pose. It is a plain cart until
 * that pose arrives.
 */

export const GAME_ASSETS = {
  mascotIdle: '/game/assets/mascot-idle.png',
  mascotRunning: '/game/assets/mascot-running.png',
  player: '/game/assets/player-monkey.svg',
  playerComposed: false,
  ghost: '/game/assets/mascot-ghost.png',
  ghostNeedsTint: true,
  win: '/game/assets/win-placeholder.svg',
} as const;
