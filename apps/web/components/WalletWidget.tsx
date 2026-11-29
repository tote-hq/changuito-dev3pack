'use client';

import { useEffect, useRef, useState } from 'react';

import { track, trackLoginStart } from '../lib/analytics';
import { CHUNK_UNITS } from '../lib/faucet-policy.ts';
import { usdcAmount } from '../lib/faucet-copy.ts';
import { balanceCopy, modeCopyFor, previewMasthead } from '../lib/mode-copy.ts';
import { headerUsdcDisplay } from '../lib/funding-link.ts';
import { modeBadgeIsReal } from '../lib/real-mode.ts';
import { widgetChrome } from '../lib/solana-session.ts';
import {
  networkForChooser,
  writeLoginNetworkPref,
} from '../lib/login-network-pref.ts';
import { pollarEnabledOn } from '../lib/pollar.ts';
import {
  clearPreviewSessionUrl,
  isLocalPreviewHost,
  previewSessionFrom,
  previewSessionUrl,
  type PreviewKind,
} from '../lib/preview-session.ts';
import { initials, profileCopy } from '../lib/profile-copy.ts';
import { resetPostHog } from '../lib/posthog.ts';
import { ensureUserCookie, forgetUserCookie } from '../lib/session-login.ts';
import { postFaucet } from '../lib/faucet-client.ts';
import { wipeLocalAccount } from '../lib/local-account.ts';
import { useBalances } from '../lib/use-balances.ts';
import { useWallet } from '../lib/use-wallet.ts';
import { uiCopy } from '../lib/ui-copy.ts';
import { useLang } from './LangProvider';
import { useNetwork } from './NetworkProvider';
import { FaucetConfirm } from './FaucetConfirm';
import { SignInChooser } from './SignInChooser';
import { ProfileModal } from './ProfileModal';
import { ReceiveModal } from './ReceiveModal';

/**
 * The wallet's half of the top bar, read right to left: the profile avatar,
 * the balance, and Cargar USDC. A Stellar session loads testnet USDC through
 * the friendbot faucet. A Solana-only session links to Circle's faucet and
 * reads `/api/solana-balance`. That pubkey never goes to the Stellar faucet.
 * Everything else that used to sit in the card here — the address, the mode,
 * Mis compras and the way out — lives in the profile's General tab
 * (ProfileModal.tsx).
 *
 * Pollar lives behind `useWallet()` (lib/use-wallet.ts), so this renders the
 * same tree whether or not the build has a Pollar key; `enabled: false` is the
 * misconfiguration, not a signed-out visitor.
 */
export function WalletWidget() {
  const wallet = useWallet();
  const lang = useLang();
  const { network, mode: appMode, mountNetwork, setMountNetwork } = useNetwork();
  const copy = uiCopy(lang).wallet;
  const mode = modeCopyFor(appMode, network, lang);
  const masthead = previewMasthead(lang);
  const address = wallet.address;
  const { data, loading, error, refresh } = useBalances(address);
  const [preview, setPreview] = useState<PreviewKind | null>(null);
  const chrome = widgetChrome({
    address,
    solanaAddress: wallet.solanaAddress ?? null,
    preview: Boolean(preview),
  });
  const solanaUsdc = useSolanaHeaderBalance(
    chrome.kind === 'solana' ? chrome.balanceUrl : null,
    balanceCopy(lang).unavailable,
  );
  const profileAddress = chrome.kind === 'solana' ? chrome.address : address;
  const balanceError = chrome.kind === 'solana' ? solanaUsdc.error : error;

  const [funding, setFunding] = useState(false);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [noteError, setNoteError] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [realVisible, setRealVisible] = useState(false);
  const [pendingLogin, setPendingLogin] = useState<PreviewKind | null>(null);
  const [receiving, setReceiving] = useState(false);
  const [showingProfile, setShowingProfile] = useState(false);
  const profileButton = useRef<HTMLButtonElement>(null);
  const fundButton = useRef<HTMLButtonElement>(null);

  // The faucet's answer floats under the bar rather than growing it, so it
  // has to go away by itself.
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    setPreview(previewSessionFrom(window.location.search, window.location.hostname));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/config/real-mode', { cache: 'no-store' })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { visible?: unknown } | null;
        if (!cancelled) setRealVisible(res.ok && body?.visible === true);
      })
      .catch(() => {
        if (!cancelled) setRealVisible(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const wasAuthed = useRef(wallet.authenticated);
  useEffect(() => {
    if (!wasAuthed.current && wallet.authenticated) {
      track('login_success');
      track('login');
    }
    wasAuthed.current = wallet.authenticated;
  }, [wallet.authenticated]);

  // After a Stellar login, mint the httpOnly `chg_user` cookie from the Pollar
  // SEP-53 signer, so /api/chat skips the guest limit and the checkout routes
  // know who is paying. Shared with the chat — see lib/session-login.ts.
  // A Solana pubkey is not passed here. That cookie is a later slice.
  useEffect(() => {
    if (!address) return;
    track('payment_view', { state: 'ready' });
    // A phone-wallet path already posted its signed proof. Asking again with
    // a null signer would record a failed login. Unused on this chain.
    if (wallet.kind === 'mobile') return;
    let cancelled = false;
    void ensureUserCookie(address, wallet.accessToken).then((ok) => {
      if (!cancelled && !ok) track('login_fail', { code: 'session' });
    });
    return () => {
      cancelled = true;
    };
  }, [address, wallet.accessToken, wallet.kind]);

  // Signing out leaves nothing of this account in the browser: the session
  // cookie, the stored chats (history, carts, receipts, postcode), Pollar's
  // session, and — by reloading — everything held in memory.
  function signOut() {
    if (preview) {
      window.location.assign(clearPreviewSessionUrl(window.location.pathname + window.location.search));
      return;
    }
    track('logout');
    setShowingProfile(false);
    forgetUserCookie();
    wipeLocalAccount();
    resetPostHog();
    void fetch('/api/session/logout', { method: 'POST', credentials: 'same-origin' })
      .catch(() => null)
      .then(() => wallet.logout())
      .catch(() => null)
      .finally(() => window.location.reload());
  }

  function pickSignIn(kind: PreviewKind) {
    setChoosing(false);
    const net = networkForChooser(kind);
    if (!pollarEnabledOn(net)) {
      // Local visual review without a Pollar key. Off localhost, say so.
      if (isLocalPreviewHost(window.location.hostname)) {
        window.location.assign(previewSessionUrl(kind, window.location.pathname + window.location.search));
        return;
      }
      setNoteError(true);
      setNote(copy.modeUnavailable);
      return;
    }
    writeLoginNetworkPref(window.localStorage, net);
    setMountNetwork(net);
    setPendingLogin(kind);
  }

  // Login after the chosen Pollar client is mounted and ready. If the
  // mount was already on that network, this runs on the same tick's effect.
  useEffect(() => {
    if (!pendingLogin) return;
    if (mountNetwork !== networkForChooser(pendingLogin)) return;
    if (!wallet.ready || !wallet.enabled) return;
    setPendingLogin(null);
    trackLoginStart(() => wallet.login());
  }, [pendingLogin, mountNetwork, wallet.ready, wallet.enabled, wallet.login]);

  async function fund() {
    if (!address) return;
    track('payment_start', { flow: 'faucet' });
    setFunding(true);
    setNote(null);
    setNoteError(false);
    try {
      await ensureUserCookie(address, wallet.accessToken);
      const res = await postFaucet({ address, sign: wallet.accessToken }, network);
      if (!res) throw new Error(copy.fundProofFailed);
      const json = await res.json().catch(() => ({}));
      // 429 carries a real answer ("you already have enough"), not a failure.
      if (!res.ok && res.status !== 429) throw new Error(json.message ?? json.error ?? `faucet failed (${res.status})`);
      track('payment_success', { flow: 'faucet', code: res.status === 429 ? 'enough' : 'ok' });
      track('faucet', { code: res.status === 429 ? 'enough' : 'ok' });
      setNoteError(false);
      setNote(json.note ?? copy.fundedAmount(usdcAmount(CHUNK_UNITS, lang)));
      refresh();
    } catch (err) {
      track('payment_fail', { flow: 'faucet', code: 'error' });
      track('failure', { code: 'faucet' });
      setNoteError(true);
      setNote(err instanceof Error ? err.message : String(err));
    } finally {
      setFunding(false);
    }
  }

  function showFailure(err: unknown) {
    setNoteError(true);
    setNote(err instanceof Error ? err.message : String(err));
  }

  function connectPhone() {
    setPhoneBusy(true);
    setNote(null);
    setNoteError(false);
    setSignedOut(false);
    trackLoginStart(() => {
      void wallet.loginMobile().catch(showFailure).finally(() => setPhoneBusy(false));
    });
  }

  if (chrome.kind === 'sign-in') {
    const android = wallet.androidChoices && wallet.enabled;
    return (
      <div
        className={
          android
            ? 'topbar-wallet is-android ph-no-capture'
            : wallet.enabled
              ? 'topbar-wallet ph-no-capture'
              : 'topbar-wallet wallet-off ph-no-capture'
        }
        title={wallet.enabled ? undefined : 'Falta NEXT_PUBLIC_POLLAR_API_KEY. Ver DEPLOY.md'}
      >
        {android ? (
          <span className="sr-only">{wallet.ready ? copy.androidLead : copy.verifying}</span>
        ) : wallet.enabled ? (
          <span className="topbar-muted topbar-hint">{masthead.hint}</span>
        ) : null}
        {android ? (
          <>
            <button
              type="button"
              className="btn topbar-btn"
              data-testid="wallet-email"
              aria-label={copy.emailAria}
              disabled={!wallet.ready}
              onClick={() => trackLoginStart(() => wallet.login('email'))}
            >
              {copy.emailCta}
            </button>
            <button
              type="button"
              className="btn topbar-btn"
              data-testid="wallet-google"
              aria-label={copy.googleAria}
              disabled={!wallet.ready}
              onClick={() => trackLoginStart(() => wallet.login('google'))}
            >
              {copy.googleCta}
            </button>
            <button
              type="button"
              className="btn topbar-btn"
              data-testid="wallet-native"
              aria-label={copy.connectAria}
              aria-busy={phoneBusy || !wallet.ready}
              disabled={phoneBusy || !wallet.ready}
              onClick={connectPhone}
            >
              {phoneBusy ? copy.nativeBusy : copy.connectCta}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn topbar-btn"
            data-testid="header-signin"
            aria-label={copy.signInAria}
            onClick={() => setChoosing(true)}
          >
            {copy.signIn}
          </button>
        )}
        {note ? (
          <p className={noteError ? 'topbar-toast is-error' : 'topbar-toast'} role={noteError ? 'alert' : 'status'}>
            {note}
          </p>
        ) : signedOut ? (
          <p className="topbar-toast" role="status">
            {copy.signedOut}
          </p>
        ) : null}
        {choosing ? <SignInChooser showReal={realVisible} onPick={pickSignIn} onClose={() => setChoosing(false)} /> : null}
      </div>
    );
  }

  const sessionReal = preview ? preview === 'real' : appMode === 'production' && network === 'mainnet';
  const isRealMode = modeBadgeIsReal(realVisible, sessionReal);

  return (
    <div className="topbar-wallet ph-no-capture">
      <span
        className="mode-badge"
        data-mode={isRealMode ? 'mainnet' : 'testnet'}
        data-testid="mode-badge"
      >
        {isRealMode ? copy.modeReal : copy.modeTest}
      </span>
      <button
        type="button"
        className="btn topbar-btn topbar-signout"
        data-testid="header-signout"
        aria-label={copy.signOut}
        onClick={signOut}
      >
        <HeaderLogoutIcon />
        <span>{copy.signOut}</span>
      </button>
      {address && wallet.androidChoices && wallet.kind === 'privy' ? (
        <button
          type="button"
          className="btn topbar-btn"
          data-testid="wallet-link"
          aria-label={copy.linkAria}
          aria-busy={phoneBusy}
          disabled={phoneBusy || !wallet.ready}
          onClick={connectPhone}
        >
          {phoneBusy ? copy.nativeBusy : copy.linkCta}
        </button>
      ) : null}
      {chrome.kind === 'solana' ? (
        <a
          className="btn topbar-btn"
          data-testid="wallet-fund"
          href={chrome.faucetHref}
          target={chrome.faucetTarget}
          rel={chrome.faucetRel}
        >
          {copy.fundCta}
        </a>
      ) : address ? (
      <button
        ref={fundButton}
        type="button"
        className="btn topbar-btn"
        data-testid="wallet-fund"
        aria-haspopup="dialog"
        onClick={() => {
          setNote(null);
          setConfirming(true);
        }}
        disabled={funding || confirming}
      >
        {funding ? copy.funding : copy.fundCta}
      </button>
      ) : null}

      {chrome.kind === 'solana' ? (
      <span className="topbar-balance" data-testid="wallet-balance">
        <strong>{solanaUsdc.text}</strong>
        <span className="topbar-unit">{mode.balanceUnit}</span>
        {solanaUsdc.loading ? <span className="sr-only">{copy.refreshing}</span> : null}
      </span>
      ) : address ? (
      <span className="topbar-balance" data-testid="wallet-balance">
        <strong>{data ? data.usdcDisplay : '-'}</strong>
        <span className="topbar-unit">{mode.balanceUnit}</span>
        {loading ? <span className="sr-only">{copy.refreshing}</span> : null}
      </span>
      ) : null}

      {profileAddress ? (
      <button
        ref={profileButton}
        type="button"
        className="avatar"
        data-testid="wallet-profile"
        aria-label={profileCopy(lang).avatarAria}
        aria-haspopup="dialog"
        onClick={() => setShowingProfile(true)}
      >
        {initials(wallet.email, profileAddress)}
      </button>
      ) : null}

      {balanceError || note ? (
        <p className={balanceError || noteError ? 'topbar-toast is-error' : 'topbar-toast'} role={balanceError || noteError ? 'alert' : 'status'}>
          {balanceError ?? note}
        </p>
      ) : null}

      {showingProfile && profileAddress ? (
        <ProfileModal
          address={profileAddress}
          email={wallet.email ?? null}
          showReceive={chrome.kind !== 'solana'}
          onLogout={signOut}
          onSaved={() => {
            setShowingProfile(false);
            setNote(profileCopy(lang).saved);
            requestAnimationFrame(() => profileButton.current?.focus());
          }}
          onReceive={() => {
            if (chrome.kind === 'solana') return;
            setShowingProfile(false);
            setReceiving(true);
          }}
          onClose={() => {
            setShowingProfile(false);
            requestAnimationFrame(() => profileButton.current?.focus());
          }}
        />
      ) : null}

      {receiving && address && chrome.kind !== 'solana' ? (
        <ReceiveModal
          address={address}
          trustline="not-needed"
          enabling={false}
          enableError={null}
          onEnable={() => {}}
          onClose={() => {
            setReceiving(false);
            requestAnimationFrame(() => profileButton.current?.focus());
          }}
        />
      ) : null}

      {confirming && address && chrome.kind !== 'solana' ? (
        <FaucetConfirm
          balanceUnits={data ? BigInt(data.usdc) : null}
          onClose={() => {
            setConfirming(false);
            requestAnimationFrame(() => fundButton.current?.focus());
          }}
          onConfirm={() => {
            setConfirming(false);
            void fund();
          }}
        />
      ) : null}
    </div>
  );
}

/** Circle devnet USDC for a Solana session. Zero prints 0.00. A failed read is not a silent dash. */
function useSolanaHeaderBalance(url: string | null, unavailable: string): {
  text: string;
  loading: boolean;
  error: string | null;
} {
  const [text, setText] = useState('-');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url) {
      setText('-');
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const read = (quiet: boolean) => {
      if (!quiet) setLoading(true);
      void fetch(url)
        .then(async (res) => {
          const json = (await res.json().catch(() => null)) as { usdc?: unknown } | null;
          if (cancelled) return;
          const shown = headerUsdcDisplay(res.ok && json ? json.usdc : null);
          setText(shown.text);
          setError(shown.unavailable ? unavailable : null);
        })
        .catch(() => {
          if (!cancelled) setError(unavailable);
        })
        .finally(() => {
          if (!cancelled && !quiet) setLoading(false);
        });
    };
    read(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') read(true);
    }, 10_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') read(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [url, unavailable]);

  return { text, loading, error };
}

function HeaderLogoutIcon() {
  return (
    <svg className="wallet-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
