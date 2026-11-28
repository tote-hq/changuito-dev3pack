import type { Metadata } from 'next';

import { GAME_TITLE } from '../../lib/game/title.ts';

import './theme.css';

export const metadata: Metadata = {
  title: GAME_TITLE,
  description: 'Esquivá las góndolas, juntá productos y superá a Don Changuito para desbloquear tu premio.',
};

export default function GameLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="chg-game-root" lang="es">
      {children}
    </div>
  );
}
