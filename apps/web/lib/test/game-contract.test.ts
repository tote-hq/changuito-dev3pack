import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GAME_ASSETS } from '../game/assets.ts';
import { gameCopy, LAUNCHER_LABEL, SHOP_URL } from '../game/copy.ts';
import { GAME_PUBLIC_ORIGIN, isGameOnlyHost, isGamePublicPath } from '../game/host.ts';
import { MANIFEST_TYPE, withManifestCharset } from '../game/manifest-headers.ts';
import { GAME_PARENT_ORIGINS } from '../game/host.ts';
import { parentTargets } from '../game/messages.ts';
import { PREVIEW_BOT_UA, previewBotMayFetch } from '../game/previews.ts';
import { AI_BOT_UA } from '../human-gate.ts';
import { GAME_TITLE } from '../game/title.ts';
import { PRIZE_HARD_CAP_ARS, PRIZE_LIST_MAX_ARS } from '../game/constants.ts';
import { isLegalPrize, prizeFor, prizeListProblems, PRIZES, type Prize } from '../game/prizes.ts';
import { gamePersistEnabled } from '../game/persist.ts';
import { GAME_FRAME_ANCESTORS, appContentSecurityPolicy, appSecurityHeaders, gameSecurityHeaders } from '../security-headers.ts';

function appSecurityHeadersHasFrameDeny(): boolean {
  return appSecurityHeaders('production', { ga: '', meta: '', clarity: '', posthog: false }).some(
    (header) => header.key === 'X-Frame-Options' && header.value === 'DENY',
  );
}

const root = fileURLToPath(new URL('../..', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const none = { ga: '', meta: '', clarity: '', posthog: false };

function textFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) textFiles(path, out);
    else if (/\.(ts|tsx|css|svg|md)$/.test(name)) out.push(path);
  }
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('prizes', () => {
  it('stays under 4000 ARS, under the hard cap, and off coffee', () => {
    assert.deepEqual(prizeListProblems(), []);
    for (const prize of PRIZES) {
      assert.ok(prize.priceArs < PRIZE_LIST_MAX_ARS);
      assert.ok(prize.priceArs <= PRIZE_HARD_CAP_ARS);
      assert.equal(isLegalPrize(prize), true);
    }
    const coffee: Prize = { id: 'cafe', name: 'Café', sku: 'X', priceArs: 1000, points: 10 };
    const rich: Prize = { id: 'oro', name: 'Canasta', sku: 'Y', priceArs: 6000, points: 10 };
    assert.equal(prizeFor(1000, [coffee]), null);
    assert.equal(prizeFor(1000, [rich]), null);
  });
});

describe('title and result screen', () => {
  it('keeps yellow off the backgrounds of the result screen and every text pair at AA', () => {
    const css = readFileSync(join(root, 'app/game/theme.css'), 'utf8');
    const section = css.slice(css.indexOf('/* Result screen'), css.indexOf('@keyframes result-rise'));
    assert.ok(section.length > 500);
    // Yellow is a rim or a ring (box-shadow, border), never a background behind words.
    assert.doesNotMatch(section, /background(-color)?:\s*(var\(--sunflower\)|#F4B942|#FFF6DF)/i);
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    const pairs: [string, string, number][] = [
      ['#2A1A14', '#FFFFFF', 4.5],
      ['#6B5A50', '#FFFFFF', 4.5],
      ['#6B5A50', '#FAFAF7', 4.5],
      ['#4E6A48', '#FFFFFF', 4.5],
      ['#FAFAF7', '#2A1A14', 4.5],
      ['#2A1A14', '#E07A5F', 4.5],
      ['#2A1A14', '#FAFAF7', 3],
    ];
    for (const [fg, bg, min] of pairs) assert.ok(ratio(fg, bg) >= min, `${fg} on ${bg}`);
  });

  it('keeps the visible title in one constant and no 60 segundos in the visible words', () => {
    assert.equal(gameCopy.title, GAME_TITLE);
    const visible = [GAME_TITLE, LAUNCHER_LABEL, ...Object.values(gameCopy).filter((v) => typeof v === 'string')].join(' ');
    assert.doesNotMatch(visible, /60 segundos|60 s\b/i);
    const layout = readFileSync(join(root, 'app/game/layout.tsx'), 'utf8');
    assert.match(layout, /title: GAME_TITLE/);
  });

  it('has a plain Ir a comprar call to action and no replay button', () => {
    assert.equal(gameCopy.goShop, 'Ir a comprar');
    assert.equal(gameCopy.another, 'Jugar otra vez');
    assert.match(SHOP_URL, /^https:\/\/sol\.changuito\.me\//);
    assert.equal('watchRival' in gameCopy, false);
    assert.equal('replayNote' in gameCopy, false);
    const runner = readFileSync(join(root, 'components/game/Runner.tsx'), 'utf8');
    assert.match(runner, /event: 'go-shop'/);
  });
});

describe('shopper words and art slots', () => {
  it('uses voseo and keeps the banned pose and the banned words out of the minute', () => {
    assert.equal(gameCopy.play, 'Jugá ahora');
    assert.match(gameCopy.crashNote, /chocás/);
    assert.match(gameCopy.crashNote, /volvés/);
    assert.equal(gameCopy.badge, 'Vos vs. Don Changuito');
    assert.doesNotMatch(`${gameCopy.lead} ${gameCopy.crashNote} ${gameCopy.pick}`, /puedes|tienes|tú/);
    const files = [
      ...textFiles(join(root, 'lib/game')),
      ...textFiles(join(root, 'components/game')),
      ...textFiles(join(root, 'app/game')),
      ...textFiles(join(root, 'public/game')),
      join(root, 'components/GameLauncher.tsx'),
      join(repo, 'BYTE_GAME.md'),
    ];
    const banned = /\u2014|\u2013|\bByte Arena\b|\bAI\b|\bIA\b|mascota-exito/i;
    for (const file of files) {
      // The chosen title says IA on purpose. Everything else stays free of it.
      assert.doesNotMatch(readFileSync(file, 'utf8').split(GAME_TITLE).join(''), banned, file);
    }
  });

  it('uses the composed monkey, the tinted ghost file, and the celebration pose', () => {
    assert.equal(GAME_ASSETS.playerIdle.endsWith('monito-empuja-carrito-idle.png'), true);
    assert.equal(GAME_ASSETS.player.endsWith('monito-empuja-carrito.png'), true);
    assert.equal(GAME_ASSETS.playerComposed, true);
    assert.equal(GAME_ASSETS.ghost.endsWith('don-changuito.png'), true);
    assert.equal(GAME_ASSETS.ghostNeedsTint, false);
    assert.equal(GAME_ASSETS.win.endsWith('exito-v2.png'), true);
    assert.equal(GAME_ASSETS.wordmark.endsWith('wordmark.png'), true);
    const names = readdirSync(join(root, 'public/game/assets'));
    assert.equal(names.includes('exito-v2.png'), true);
    assert.equal(
      names.some((name) => /mascota-exito|cart-idle|cart-corriendo|mascot-festejo|player-monkey|win-placeholder/.test(name)),
      false,
    );
  });
});

describe('framing and the contract', () => {
  it('frames only the minute, and the shopper page still refuses frames', () => {
    const shopper = appContentSecurityPolicy('production', none);
    assert.match(shopper, /frame-ancestors 'none'/);
    const game = gameSecurityHeaders('production', none).find((header) => header.key === 'Content-Security-Policy')?.value ?? '';
    assert.match(game, new RegExp(`frame-ancestors ${GAME_FRAME_ANCESTORS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.doesNotMatch(game, /frame-ancestors 'none'/);
    // frame-ancestors names every Byte Arena origin, and no X-Frame-Options contradicts it.
    for (const origin of ['https://app.bytearena.fun', 'https://bytearena.fun', 'https://www.bytearena.fun']) {
      assert.match(game, new RegExp(`frame-ancestors[^;]*${origin.replace(/\./g, '\\.')}`));
    }
    assert.equal(
      gameSecurityHeaders('production', none).some((header) => header.key === 'X-Frame-Options'),
      false,
    );
    assert.equal(appSecurityHeadersHasFrameDeny(), true);
  });

  it('serves only the game on the workers.dev host Byte Arena reaches', () => {
    assert.equal(isGameOnlyHost('changuito-sol.changuito.workers.dev'), true);
    assert.equal(isGameOnlyHost('sol.changuito.me'), false);
    assert.equal(isGameOnlyHost('app.changuito.me'), false);
    assert.match(GAME_PUBLIC_ORIGIN, /^https:\/\/[a-z0-9-]+\.changuito\.workers\.dev$/);
    for (const path of ['/BYTE_GAME.md', '/api/game/start', '/api/game/move', '/game', '/game/watch/g_1', '/game/assets/wordmark.png']) {
      assert.equal(isGamePublicPath(path), true, path);
    }
    for (const path of ['/', '/api/chat', '/api/checkout/events', '/api/gamer', '/gamer', '/admin', '/api/human']) {
      assert.equal(isGamePublicPath(path), false, path);
    }
    const middleware = readFileSync(join(root, 'middleware.ts'), 'utf8');
    assert.match(middleware, /isGameOnlyHost\(req\.nextUrl\.hostname\)/);
    const config = readFileSync(join(root, 'next.config.ts'), 'utf8');
    assert.match(config, /source: '\/\(\(\?!game\(\?:\/\|\$\)\)\.\*\)'/);
  });

  it('keeps espresso text on the aisle colors at AA', () => {
    const css = readFileSync(join(root, 'app/game/theme.css'), 'utf8');
    const token = (name: string) => {
      const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
      assert.ok(match, name);
      return match[1]!;
    };
    assert.ok(ratio(token('chg-game-ink'), token('chg-game-bg')) >= 4.5);
    assert.ok(ratio(token('chg-game-ink'), token('chg-game-sun')) >= 4.5);
    assert.ok(ratio(token('chg-game-ink'), token('chg-game-lane')) >= 4.5);
    assert.ok(ratio(token('chg-game-shelf-ink'), token('chg-game-shelf')) >= 4.5);
    assert.equal(css.includes('color: var(--chg-game-clay)'), false);
  });

  it('the manifest matches the public spec', () => {
    const text = readFileSync(join(repo, 'BYTE_GAME.md'), 'utf8');
    const block = text.match(/```json\n([\s\S]*?)\n```/);
    assert.ok(block);
    const doc = JSON.parse(block![1]!) as {
      name: string;
      api: {
        baseUrl: string;
        start: { method: string; path: string; save: { apiKey: string; gameId: string } };
        auth: { header: string; value: string };
        state: { method: string; path: string };
        actions: { name: string; method: string; path: string; params: { direction: { choices: string[]; required: boolean }; step: { required: boolean } } }[];
        finish: { path: string; equals: string[] };
        result: { win: { path: string; equals: boolean[] }; score: { path: string; label: string } };
        watchUrl: string;
        playUrl: string;
      };
    };
    assert.equal(doc.name, GAME_TITLE);
    assert.equal(text.split('\n')[0], `# ${GAME_TITLE}`);
    assert.equal(readFileSync(join(root, 'public/BYTE_GAME.md'), 'utf8'), text);
    assert.equal(doc.api.baseUrl, GAME_PUBLIC_ORIGIN);
    assert.equal(doc.api.start.method, 'POST');
    assert.equal(doc.api.start.path, '/api/game/start');
    assert.equal(doc.api.start.save.apiKey, 'apiKey');
    assert.equal(doc.api.start.save.gameId, 'gameId');
    assert.equal(doc.api.auth.value, 'Bearer {{apiKey}}');
    assert.equal(doc.api.state.path, '/api/game/state');
    assert.deepEqual(doc.api.actions[0]?.params.direction.choices, ['left', 'right', 'stay']);
    assert.equal(doc.api.actions[0]?.params.direction.required, true);
    assert.equal(doc.api.actions[0]?.params.step.required, true);
    assert.deepEqual(doc.api.finish.equals, ['finished', 'crashed']);
    assert.deepEqual(doc.api.result.win, { path: 'beatRival', equals: [true] });
    assert.equal(doc.api.result.score.path, 'score');
    assert.equal(doc.api.result.score.label, 'pts');
    assert.equal(doc.api.watchUrl, `${GAME_PUBLIC_ORIGIN}/game/watch/{{gameId}}`);
    assert.equal(doc.api.playUrl, `${GAME_PUBLIC_ORIGIN}/game`);
    assert.equal(text.includes('localhost'), false);
    assert.match(text, /Entry is free/);
    assert.match(text, /Don Changuito/);
    const prose = text.slice(0, text.indexOf('```json'));
    assert.ok(prose.length < 2000);
    assert.ok(prose.length > 400);
    const served = readFileSync(join(root, 'public/BYTE_GAME.md'), 'utf8');
    assert.equal(served, text);
  });

  it('does not open the database outside production', () => {
    assert.equal(gamePersistEnabled({ NODE_ENV: 'test', DATABASE_URL: 'postgres://local' }), false);
    assert.equal(gamePersistEnabled({ NODE_ENV: 'production', DATABASE_URL: 'postgres://local' }), true);
    assert.equal(gamePersistEnabled({ NODE_ENV: 'production', DATABASE_URL: 'postgres://local', GAME_STORE: 'memory' }), false);
  });

  it('middleware allows the game API before the shopper gate', () => {
    const src = readFileSync(join(root, 'middleware.ts'), 'utf8');
    const game = src.indexOf('isGameApi(path)');
    const bot = src.indexOf('AI_BOT_UA.test');
    assert.ok(game > 0 && game < bot);
    assert.ok(src.indexOf('guardApi(req, path)') > 0 && src.indexOf('guardApi(req, path)') < game);
  });
});

describe('phone layout', () => {
  const css = readFileSync(join(root, 'app/game/theme.css'), 'utf8');
  const start = css.indexOf('@media (max-width: 820px) and (orientation: portrait), (max-width: 600px), (orientation: landscape) and (max-height: 540px) {');
  const end = css.indexOf('@media (prefers-reduced-motion: reduce)');
  const phone = css.slice(start, end);

  it('fills the visible viewport on a portrait phone and stops scaling the desktop card', () => {
    assert.ok(start > 0 && end > start);
    assert.match(phone, /height:\s*100dvh/);
    assert.match(phone, /env\(safe-area-inset-top/);
    assert.match(phone, /env\(safe-area-inset-bottom/);
    assert.match(phone, /\.stage-fit\s*\{[^}]*transform:\s*none\s*!important/);
    assert.match(phone, /\.hero-row\s*\{[^}]*grid-template-columns:\s*1fr;/);
    // Thumb-sized steering.
    const ctrl = /\.ctrl\s*\{[^}]*min-height:\s*(\d+)px/.exec(phone);
    assert.ok(ctrl && Number(ctrl[1]) >= 64, 'steering buttons are at least 64px tall');
    assert.match(phone, /\.cta-wrap \.cta\s*\{[^}]*min-height:\s*(6\d|[7-9]\d)px/);
  });

  it('keeps yellow off every phone background and the text on it at AA', () => {
    assert.doesNotMatch(phone, /background(-color)?:\s*(var\(--sunflower\)|#F4B942|#FFF6DF)/i);
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    const pairs: [string, string][] = [
      ['#2A1A14', '#FFFFFF'],
      ['#FAFAF7', '#2A1A14'],
      ['#3B525C', '#FFFFFF'],
      ['#2A1A14', '#E8F1F4'],
      ['#6B5A50', '#FAFAF7'],
    ];
    for (const [fg, bg] of pairs) assert.ok(ratio(fg, bg) >= 4.5, `${fg} on ${bg}`);
  });

  it('lets a short tap steer toward the touched side and says so in voseo', () => {
    const runner = readFileSync(join(root, 'components/game/Runner.tsx'), 'utf8');
    assert.match(runner, /box\.left \+ box\.width \/ 2/);
    assert.match(runner, /var\(--lane-k, 1\)/);
    assert.match(gameCopy.howToTouch, /Tocá/);
    assert.doesNotMatch(gameCopy.howToTouch, /[\u2013\u2014]/);
  });
});

describe('manifest content type', () => {
  const url = 'https://changuito-sol.changuito.workers.dev';
  it('adds the charset to the markdown manifest and touches nothing else', async () => {
    const plain = new Response('# Jugá', { headers: { 'content-type': 'text/markdown' } });
    const fixed = withManifestCharset(new Request(`${url}/BYTE_GAME.md`), plain);
    assert.equal(fixed.headers.get('content-type'), MANIFEST_TYPE);
    assert.equal(MANIFEST_TYPE, 'text/markdown; charset=utf-8');
    assert.equal(await fixed.text(), '# Jugá');

    const done = new Response('x', { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
    assert.equal(withManifestCharset(new Request(`${url}/BYTE_GAME.md`), done), done);

    const other = new Response('x', { headers: { 'content-type': 'text/markdown' } });
    assert.equal(withManifestCharset(new Request(`${url}/other.md`), other), other);

    const html = new Response('x', { headers: { 'content-type': 'text/html' } });
    assert.equal(withManifestCharset(new Request(`${url}/BYTE_GAME.md`), html), html);
  });
});

describe('messages to the arena', () => {
  const own = 'https://sol.changuito.me';
  it('reaches the arena that framed the game and never an unknown page', () => {
    assert.deepEqual(parentTargets({ own, referrer: 'https://app.bytearena.fun/play/42' }), [own, 'https://app.bytearena.fun']);
    assert.deepEqual(parentTargets({ own, referrer: '', ancestors: ['https://www.bytearena.fun'] }), [own, 'https://www.bytearena.fun']);
    // The shop frames the game on its own origin.
    assert.deepEqual(parentTargets({ own, referrer: 'https://sol.changuito.me/' }), [own]);
    // A page that is not allowed to frame it hears nothing, even if it tries.
    assert.deepEqual(parentTargets({ own, referrer: 'https://evil.example/x' }), [own]);
    // Referrer stripped and no ancestor list: every allowed origin, and a wrong target gets nothing.
    assert.deepEqual(parentTargets({ own, referrer: '' }), [own, ...GAME_PARENT_ORIGINS]);
  });

  it('lists the same origins in frame-ancestors', () => {
    for (const origin of GAME_PARENT_ORIGINS) assert.ok(GAME_FRAME_ANCESTORS.includes(origin));
  });
});

describe('link previews', () => {
  it('lets only the named preview crawlers read the game page and its image', () => {
    const agents = [
      'WhatsApp/2.23.20.0',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'Twitterbot/1.0',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'TelegramBot (like TwitterBot)',
      'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
      'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
    ];
    for (const ua of agents) {
      assert.ok(PREVIEW_BOT_UA.test(ua), ua);
      assert.equal(AI_BOT_UA.test(ua), false, `${ua} is not an AI crawler`);
    }
    assert.equal(PREVIEW_BOT_UA.test('GPTBot/1.0'), false);
    assert.equal(PREVIEW_BOT_UA.test('Mozilla/5.0 (iPhone) Safari'), false);
    assert.equal(previewBotMayFetch('/game', 'GET'), true);
    assert.equal(previewBotMayFetch('/game/og.png', 'HEAD'), true);
    for (const path of ['/', '/api/chat', '/api/game/start', '/game/watch/x', '/admin', '/privacidad']) {
      assert.equal(previewBotMayFetch(path, 'GET'), false, path);
    }
    assert.equal(previewBotMayFetch('/robots.txt', 'GET'), true);
    assert.equal(previewBotMayFetch('/game', 'POST'), false);
    // The page gate is gone, so previews and every other client read pages.
    const src = readFileSync(join(root, 'middleware.ts'), 'utf8');
    assert.doesNotMatch(src, /PREVIEW_BOT_UA/);
  });

  it('declares the card in Spanish with a 1200x630 image from brand assets', () => {
    const layout = readFileSync(join(root, 'app/game/layout.tsx'), 'utf8');
    assert.match(layout, /summary_large_image/);
    assert.match(layout, /width: 1200/);
    assert.match(layout, /height: 630/);
    assert.match(layout, /og\.png/);
    assert.doesNotMatch(gameCopy.lead, /[\u2013\u2014]/);
    assert.match(gameCopy.lead, /Esquivá/);
    const png = readFileSync(join(root, 'public/game/og.png'));
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    assert.ok(png.length < 300_000, 'small enough for WhatsApp');
    const robots = readFileSync(join(root, 'app/robots.ts'), 'utf8');
    assert.match(robots, /allow: '\/'/);
    assert.match(robots, /disallow: \['\/api\/'/);
  });
});

describe('house rival copy', () => {
  it('labels the fallback clearly, in voseo, with no dashes', () => {
    assert.equal(gameCopy.houseTag, 'Rival de la casa');
    assert.equal(gameCopy.houseCard, 'Don Changuito · Rival de la casa');
    assert.equal(gameCopy.houseScore(120), 'Casa: 120 pts');
    assert.match(gameCopy.houseMeta(808), /superá a la casa/);
    for (const text of [gameCopy.houseTag, gameCopy.houseCard, gameCopy.houseScore(1), gameCopy.houseMeta(1)]) {
      assert.doesNotMatch(text, /[\u2013\u2014]/);
    }
  });

  it('documents the fallback in the manifest and keeps both copies equal', () => {
    const root = fileURLToPath(new URL('../../../../', import.meta.url));
    const web = fileURLToPath(new URL('../../public/BYTE_GAME.md', import.meta.url));
    const text = readFileSync(web, 'utf8');
    assert.match(text, /rival\.house is true/);
    assert.match(text, /House rival/);
    assert.match(text, /never counted in rankings/);
    assert.equal(readFileSync(join(root, 'BYTE_GAME.md'), 'utf8'), text);
  });
});
