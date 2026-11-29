import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { __setConfigForTests, realModeVisible } from '../config.ts';
import { modeBadgeIsReal } from '../real-mode.ts';
import { uiCopy } from '../ui-copy.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('the shop no longer mounts the beta onboarding banner', () => {
  const page = readFileSync(join(root, 'app/page.tsx'), 'utf8');
  assert.doesNotMatch(page, /BetaOnboarding/);
});

test('the header offers Sign in, and hides the unwired phone button on the web bar', () => {
  const widget = readFileSync(join(root, 'components/WalletWidget.tsx'), 'utf8');
  assert.match(widget, /data-testid="header-signin"/);
  assert.match(widget, /data-testid="header-signout"/);
  assert.match(widget, /SignInChooser/);
  const chooser = readFileSync(join(root, 'components/SignInChooser.tsx'), 'utf8');
  assert.match(chooser, /testId="signin-chooser"/);
  assert.match(chooser, /data-testid="signin-real"/);
  assert.match(chooser, /data-testid="signin-test"/);
  assert.doesNotMatch(widget, /data-testid="wallet-mobile"/);
  const copy = uiCopy('es').wallet;
  assert.equal(copy.signIn, 'Iniciar sesión');
  assert.equal(copy.signOut, 'Salir');
  assert.equal(copy.modeReal, 'Modo real');
  assert.equal(copy.modeTest, 'Modo pruebas');
});

test('real mode stays hidden until real_mode_visible is on', async () => {
  __setConfigForTests({});
  assert.equal(await realModeVisible(), false);
  __setConfigForTests({ real_mode_visible: 'true' });
  assert.equal(await realModeVisible(), true);
  __setConfigForTests({ real_mode_visible: false });
  assert.equal(await realModeVisible(), false);
  __setConfigForTests(null);
  assert.equal(modeBadgeIsReal(false, true), false);
  assert.equal(modeBadgeIsReal(true, false), false);
  assert.equal(modeBadgeIsReal(true, true), true);
  const chooser = readFileSync(join(root, 'components/SignInChooser.tsx'), 'utf8');
  const guard = chooser.indexOf('showReal ?');
  const real = chooser.indexOf('data-testid="signin-real"');
  assert.ok(guard !== -1 && real > guard);
  const widget = readFileSync(join(root, 'components/WalletWidget.tsx'), 'utf8');
  assert.match(widget, /modeBadgeIsReal\(/);
  assert.match(widget, /showReal=\{realVisible\}/);
  assert.match(chooser, /data-testid="signin-test"/);
  const access = readFileSync(join(root, 'lib/network-access.ts'), 'utf8');
  assert.match(access, /REAL_MODE_ALLOWLIST_ADDRESSES/);
  assert.match(access, /REAL_MODE_OPEN_TO_ALL/);
});

test('each chooser option mounts its own Pollar network, then signs in', () => {
  const widget = readFileSync(join(root, 'components/WalletWidget.tsx'), 'utf8');
  assert.match(widget, /networkForChooser/);
  assert.match(widget, /setMountNetwork\(net\)/);
  assert.match(widget, /pollarEnabledOn\(net\)/);
  assert.match(widget, /wallet\.login\(\)/);
  const provider = readFileSync(join(root, 'components/WalletProvider.tsx'), 'utf8');
  assert.match(provider, /key=\{net\}/);
  assert.match(provider, /mountNetwork/);
  const css = readFileSync(join(root, 'app/globals.css'), 'utf8');
  const at = css.indexOf(".mode-badge[data-mode='mainnet'] {");
  assert.ok(at >= 0);
  const body = css.slice(at, css.indexOf('}', at));
  assert.match(body, /background:\s*var\(--surface\)/);
  assert.doesNotMatch(body, /background:\s*var\(--brand\)/);
});
