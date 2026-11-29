import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the ticket has no connect-wallet button and Ya Pagué is not gated on Pollar', () => {
  const source = readFileSync(new URL('../../app/r/[id]/ticket.tsx', import.meta.url), 'utf8');
  assert.equal(source.includes('Conectá tu wallet'), false);
  assert.equal(source.includes('connect-wallet'), false);
  assert.equal(source.includes('openLoginModal'), false);
  assert.match(source, /data-testid="ya-pague" disabled=\{busy\}/);
  assert.equal(source.includes('disabled={busy || !ready}'), false);
  assert.match(source, /fetch\('\/api\/demo-paid'/);
});
