/**
 * Link-preview crawlers: the bots that fetch a page once so a chat app or a
 * social site can draw a card. They are allowed on the game page and its
 * preview image, and nowhere else. The shop and every API stay closed to them
 * like any other bot.
 *
 * Only these names count. Anything else that says it is a bot keeps the old
 * rules.
 */
export const PREVIEW_BOT_UA =
  /WhatsApp|facebookexternalhit|Twitterbot|Slackbot-LinkExpanding|TelegramBot|LinkedInBot|Discordbot/i;

/** The game's shareable image. 1200x630, brand assets only. */
export const GAME_OG_PATH = '/game/og.png';

/** What a preview crawler may read. */
export function previewBotMayFetch(pathname: string, method: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;
  // robots.txt is read first by crawlers that honor it.
  return pathname === '/game' || pathname === GAME_OG_PATH || pathname === '/robots.txt';
}
