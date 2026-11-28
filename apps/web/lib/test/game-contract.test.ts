import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GAME_ASSETS } from '../game/assets.ts';
import { gameCopy, LAUNCHER_LABEL, SHOP_URL } from '../game/copy.ts';
import { GAME_PUBLIC_ORIGIN, isGameOnlyHost, isGamePublicPath } from '../game/host.ts';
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
  });
});
