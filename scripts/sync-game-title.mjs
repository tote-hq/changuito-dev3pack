// Copies GAME_TITLE (apps/web/lib/game/title.ts) into the two static manifests.
// Run after changing the title: node scripts/sync-game-title.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = readFileSync(`${root}apps/web/lib/game/title.ts`, 'utf8');
const match = source.match(/GAME_TITLE\s*=\s*'([^']+)'/);
if (!match) throw new Error('GAME_TITLE not found in apps/web/lib/game/title.ts');
const title = match[1];

for (const file of ['BYTE_GAME.md', 'apps/web/public/BYTE_GAME.md']) {
  const path = `${root}${file}`;
  const text = readFileSync(path, 'utf8')
    .replace(/^# .*$/m, `# ${title}`)
    .replace(/("name":\s*)"[^"]*"/, `$1"${title.replace(/"/g, '\\"')}"`);
  writeFileSync(path, text);
  console.log(`${file}: ${title}`);
}
