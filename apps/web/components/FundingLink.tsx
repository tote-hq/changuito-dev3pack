'use client';

import { useEffect, useRef, useState } from 'react';

import { fundWatchAfterCopy, fundWatchOnPoll, fundingButtonState, showFundingButton, type FundWatch } from '../lib/funding-link.ts';
import { readSolanaUsdc } from '../lib/solana-usdc-read.ts';
import { uiCopy } from '../lib/ui-copy.ts';
import { useWallet } from '../lib/use-wallet.ts';
import { useLang } from './LangProvider';

const BASELINE = 'chg_fund_baseline';

/**
 * Secondary cart action. It writes the funding row and copies the pay link.
 * The funded line is cart copy, not an agent message.
 */
export function FundingLink({ centavos }: { centavos: number }) {
  const wallet = useWallet();
  const words = uiCopy(useLang());
  const copy = words.cart;
  const address = wallet.solanaAddress ?? null;
  const [watch, setWatch] = useState<FundWatch>({ phase: 'idle' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const funded = watch.phase === 'funded';
  const button = fundingButtonState(copied);

  useEffect(() => {
    return () => {
      if (copiedTimer.current !== null) clearTimeout(copiedTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!address) return;
    const raw = sessionStorage.getItem(`${BASELINE}:${address}`);
    if (raw === null) return;
    const baseline = Number(raw);
    if (Number.isFinite(baseline)) setWatch({ phase: 'watching', baseline });
  }, [address]);

  useEffect(() => {
    if (!address || watch.phase !== 'watching') return;
    const poll = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void readSolanaUsdc(address)
        .then((usdc) => {
          setWatch((current) => fundWatchOnPoll(current, usdc));
        })
        .catch(() => {});
    };
    const timer = setInterval(poll, 5000);
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [address, watch]);

  if (!showFundingButton(address, centavos) && !funded) return null;

  function clearCopiedTimer() {
    if (copiedTimer.current === null) return;
    clearTimeout(copiedTimer.current);
    copiedTimer.current = null;
  }

  async function copyLink() {
    if (!address) return;
    setBusy(true);
    setNote(null);
    setCopied(false);
    clearCopiedTimer();
    try {
      const res = await fetch('/api/funding-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ wallet: address, amountArs: centavos / 100 }),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error ?? 'link failed');
      await navigator.clipboard.writeText(json.url);
      const balance = await readSolanaUsdc(address).catch(() => null);
      const next = fundWatchAfterCopy(balance);
      setWatch(next);
      if (next.phase === 'watching') sessionStorage.setItem(`${BASELINE}:${address}`, String(next.baseline));
      setCopied(true);
      copiedTimer.current = setTimeout(() => {
        copiedTimer.current = null;
        setCopied(false);
      }, 1_500);
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'link failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {funded ? (
        <p data-testid="funded-line" role="status">
          {copy.fundedLine}
        </p>
      ) : null}
      {showFundingButton(address, centavos) ? (
        <span role="status" aria-live="polite">
          <button
            type="button"
            className={button.className}
            data-testid="copy-funding-link"
            data-copied={copied ? 'true' : undefined}
            style={{ minHeight: 44, minWidth: 44 }}
            disabled={busy}
            onClick={() => void copyLink()}
          >
            {button.label === 'copied' ? (
              <>
                <span aria-hidden="true">✓</span> {words.field.copied}
              </>
            ) : (
              copy.fundingCta
            )}
          </button>
        </span>
      ) : null}
      {note ? <p className="cart-warn">{note}</p> : null}
    </>
  );
}
