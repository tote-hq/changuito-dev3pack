import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  CIRCLE_FAUCET_URL,
  chatIdentity,
  sessionAddresses,
  solanaWalletFrom,
  widgetChrome,
} from '../solana-session.ts';
import { loginGateBannerText } from '../login-constants.ts';

const SOLANA = '57NLdwkHrqRrmydcVzWLQup4D5yRuC6W4MHqYeuYUgFi';
const STELLAR = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

describe('solanaWalletFrom', () => {
  it('picks the SOLANA entry and ignores Stellar and empty rows', () => {
    assert.equal(
      solanaWalletFrom([
        { chain: 'STELLAR', address: STELLAR },
        { chain: 'SOLANA', address: '  ' },
        { chain: 'SOLANA', address: ` ${SOLANA} ` },
        { address: SOLANA },
      ]),
      SOLANA,
    );
    assert.equal(solanaWalletFrom([{ chain: 'STELLAR', address: STELLAR }]), null);
    assert.equal(solanaWalletFrom([]), null);
  });
});

describe('sessionAddresses', () => {
  it('keeps a Stellar G-address and puts the pubkey on solanaAddress', () => {
    assert.deepEqual(
      sessionAddresses({
        walletAddress: STELLAR,
        wallets: [
          { chain: 'STELLAR', address: STELLAR },
          { chain: 'SOLANA', address: SOLANA },
        ],
      }),
      { address: STELLAR, solanaAddress: SOLANA },
    );
  });

  it('does not treat the SOLANA entry as the Stellar address when getWallet() is null', () => {
    assert.deepEqual(
      sessionAddresses({
        walletAddress: null,
        wallets: [{ chain: 'SOLANA', address: SOLANA }],
      }),
      { address: null, solanaAddress: SOLANA },
    );
    assert.deepEqual(
      sessionAddresses({
        walletAddress: SOLANA,
        wallets: [{ chain: 'SOLANA', address: SOLANA }],
      }),
      { address: null, solanaAddress: SOLANA },
    );
  });
});

describe('chatIdentity', () => {
  it('treats a SIWS pubkey as signed in and leaves the Stellar address null', () => {
    const identity = chatIdentity({ authenticated: true, address: null, solanaAddress: SOLANA });
    assert.equal(identity.signedIn, true);
    assert.equal(identity.address, null);
    assert.equal(identity.solanaAddress, SOLANA);
    assert.equal(loginGateBannerText({ isAuthenticated: identity.signedIn, loginRequired: true }, 'en'), null);
    assert.equal(loginGateBannerText({ isAuthenticated: identity.signedIn, loginRequired: true }, 'es'), null);
    const chat = readFileSync(join(import.meta.dirname, '../../components/Chat.tsx'), 'utf8');
    assert.match(chat, /chatIdentity\(/);
    assert.match(chat, /identity\.signedIn/);
    assert.match(chat, /ensureSolanaUserCookie/);
    assert.doesNotMatch(chat, /ensureUserCookie\(\s*solanaAddress/);
    assert.doesNotMatch(chat, /ensureUserCookie\(\s*wallet\.solanaAddress/);
  });
});

describe('widgetChrome', () => {
  it('only solanaAddress renders avatar + Circle link, not Sign in', () => {
    const view = widgetChrome({ address: null, solanaAddress: SOLANA, preview: false });
    assert.equal(view.kind, 'solana');
    if (view.kind !== 'solana') return;
    assert.equal(view.showSignIn, false);
    assert.equal(view.showAvatar, true);
    assert.equal(view.faucetHref, CIRCLE_FAUCET_URL);
    assert.equal(view.faucetHref, 'https://faucet.circle.com');
    assert.equal(view.faucetTarget, '_blank');
    assert.equal(view.faucetRel, 'noopener noreferrer');
    assert.equal(view.balanceUrl, `/api/solana-balance?wallet=${encodeURIComponent(SOLANA)}`);
    assert.equal(view.openFaucetConfirm, false);
    assert.equal(view.callFaucetApi, false);

    assert.equal(widgetChrome({ address: null, solanaAddress: null, preview: false }).kind, 'sign-in');
    assert.equal(widgetChrome({ address: STELLAR, solanaAddress: SOLANA, preview: false }).kind, 'stellar');

    const widget = readFileSync(join(import.meta.dirname, '../../components/WalletWidget.tsx'), 'utf8');
    assert.match(widget, /widgetChrome\(/);
    assert.match(widget, /chrome\.kind === 'sign-in'/);
    assert.match(widget, /chrome\.faucetHref/);
    assert.match(widget, /chrome\.faucetTarget/);
    assert.match(widget, /chrome\.faucetRel/);
    assert.match(widget, /chrome\.kind === 'solana' \? chrome\.address : null/);
    assert.match(widget, /readSolanaUsdc\(/);
    assert.doesNotMatch(widget, /\/api\/solana-balance/);
    assert.match(widget, /data-testid="wallet-profile"/);
    assert.match(widget, /data-testid="wallet-fund"/);
    assert.match(widget, /useBalances\(address\)/);
    assert.match(widget, /showReceive=\{chrome\.kind !== 'solana'\}/);
    assert.doesNotMatch(widget, /postFaucet\(\s*\{\s*address:\s*wallet\.solanaAddress/);
    assert.doesNotMatch(widget, /ensureUserCookie\(\s*wallet\.solanaAddress/);
  });
});
