'use client';

import { useEffect, useState } from 'react';

import { LAUNCHER_LABEL, gameCopy } from '../lib/game/copy.ts';
import { GAME_ASK_EVENT, isGameParentMessage } from '../lib/game/messages.ts';

export function GameLauncher() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!isGameParentMessage(event.data)) return;
      if (event.data.event === 'close') {
        setOpen(false);
        return;
      }
      if (event.data.event === 'ask' && event.data.prize) {
        window.dispatchEvent(new CustomEvent(GAME_ASK_EVENT, { detail: { text: gameCopy.askSentence(event.data.prize.name) } }));
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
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
          <iframe className="game-frame" title={gameCopy.title} src="/game?embed=1" data-testid="changuito-game-frame" />
        </div>
      ) : null}
    </>
  );
}
