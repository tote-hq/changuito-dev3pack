/**
 * The visible name of the game. One line to change.
 *
 * It feeds the page title, the on-screen heading, the launcher aria label and the
 * dialog label. BYTE_GAME.md and apps/web/public/BYTE_GAME.md are static, so after
 * changing this line run `node scripts/sync-game-manifest.mjs` to copy it there.
 * A test fails when the three disagree.
 */
export const GAME_TITLE = 'Jugá vs. un Changuito de IA';
