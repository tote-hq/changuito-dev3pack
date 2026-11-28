// Copies GAME_TITLE (apps/web/lib/game/title.ts) and GAME_PUBLIC_ORIGIN
// (apps/web/lib/game/host.ts) into the two static manifests.
// Run after changing either one: node scripts/sync-game-manifest.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
function constant(file, name) {
  const match = readFileSync(`${root}${file}`, 'utf8').match(new RegExp(`${name}\\s*=\\s*'([^']+)'`));
  if (!match) throw new Error(`${name} not found in ${file}`);
  return match[1];
}
const title = constant('apps/web/lib/game/title.ts', 'GAME_TITLE');
const origin = constant('apps/web/lib/game/host.ts', 'GAME_PUBLIC_ORIGIN');

for (const file of ['BYTE_GAME.md', 'apps/web/public/BYTE_GAME.md']) {
  const path = `${root}${file}`;
  const text = readFileSync(path, 'utf8')
    .replace(/^# .*$/m, `# ${title}`)
    .replace(/("name":\s*)"[^"]*"/, `$1"${title.replace(/"/g, '\\"')}"`)
    .replace(/("baseUrl":\s*)"[^"]*"/, `$1"${origin}"`)
    .replace(/("watchUrl":\s*)"[^"]*(\/game\/watch\/\{\{gameId\}\})"/, `$1"${origin}$2"`)
    .replace(/("playUrl":\s*)"[^"]*"/, `$1"${origin}/game"`);
  writeFileSync(path, text);
  console.log(`${file}: ${title} at ${origin}`);
}
