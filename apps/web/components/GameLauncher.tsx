'use client';

import { useEffect, useRef, useState } from 'react';

import { LAUNCHER_LABEL, gameCopy } from '../lib/game/copy.ts';
import {
  GAME_ASK_EVENT,
  GAME_BEFORE_CART_EVENT,
  GAME_CART_READY_EVENT,
  isGameParentMessage,
} from '../lib/game/messages.ts';

export function GameLauncher() {
  const [open, setOpen] = useState(false);
  const pendingCart = useRef<string | null>(null);
  const prizeName = useRef<string | null>(null);

  useEffect(() => {
    const onBeforeCart = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text?.trim();
      if (!text) return;
      pendingCart.current = text;
      prizeName.current = null;
      setOpen(true);
    };
    window.addEventListener(GAME_BEFORE_CART_EVENT, onBeforeCart);
    return () => window.removeEventListener(GAME_BEFORE_CART_EVENT, onBeforeCart);
  }, []);

  useEffect(() => {
    if (!open) return;
    const finishCart = () => {
      const text = pendingCart.current;
      if (!text) return;
      pendingCart.current = null;
      const prize = prizeName.current;
      prizeName.current = null;
      const message = prize ? `${text} ${gameCopy.askSentence(prize)}` : text;
      window.dispatchEvent(new CustomEvent(GAME_CART_READY_EVENT, { detail: { text: message } }));
      setOpen(false);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!isGameParentMessage(event.data)) return;
      if (event.data.prize && (event.data.event === 'finished' || event.data.event === 'ask' || event.data.event === 'go-shop')) {
        prizeName.current = event.data.prize.name;
      }
      if (event.data.event === 'ask' && event.data.prize) {
        if (pendingCart.current) {
          finishCart();
          return;
        }
        window.dispatchEvent(new CustomEvent(GAME_ASK_EVENT, { detail: { text: gameCopy.askSentence(event.data.prize.name) } }));
        setOpen(false);
        return;
      }
      if (event.data.event === 'close' || event.data.event === 'go-shop') {
        if (pendingCart.current) finishCart();
        else setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (pendingCart.current) finishCart();
      else setOpen(false);
    };
    window.addEventListener('message', onMessage);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button type="button" className="btn btn-ghost game-launch" data-testid="open-game" onClick={() => setOpen(true)}>
        {LAUNCHER_LABEL}
      </button>
      {open ? (
        <div className="game-overlay" role="dialog" aria-modal="true" aria-label={gameCopy.title} data-testid="game-modal">
          <iframe className="game-frame" title={gameCopy.title} src="/game?embed=1&host=shop" data-testid="changuito-game-frame" />
        </div>
      ) : null}
    </>
  );
}
