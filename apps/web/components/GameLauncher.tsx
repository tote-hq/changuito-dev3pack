'use client';

import { useEffect, useState } from 'react';

import { gameCopy, launcherCopy } from '../lib/game/copy.ts';
import { GAME_ASK_EVENT, isGameParentMessage, type GamePrizeMessage } from '../lib/game/messages.ts';
import { Modal } from './Modal';
import { useLang } from './LangProvider';

export function GameLauncher() {
  const lang = useLang();
  const copy = launcherCopy[lang];
  const [open, setOpen] = useState(false);
  const [prize, setPrize] = useState<GamePrizeMessage | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!isGameParentMessage(event.data)) return;
      if ((event.data.event === 'finished' || event.data.event === 'crashed') && event.data.verified) {
        setPrize(event.data.prize);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const ask = () => {
    if (!prize) return;
    window.dispatchEvent(new CustomEvent(GAME_ASK_EVENT, { detail: { text: gameCopy.askSentence(prize.name) } }));
    setOpen(false);
  };

  return (
    <>
      <button type="button" className="btn btn-ghost game-launch" data-testid="open-game" onClick={() => { setPrize(null); setOpen(true); }}>
        {copy.open}
      </button>
      {open ? (
        <Modal title={copy.title} onClose={() => setOpen(false)} className="modal-wide game-modal" testId="game-modal">
          <iframe className="game-frame" title={copy.frame} src="/game?embed=1" data-testid="changuito-game-frame" />
          {prize ? (
            <button type="button" className="btn" data-testid="game-ask-prize" onClick={ask}>
              {copy.ask}
            </button>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
