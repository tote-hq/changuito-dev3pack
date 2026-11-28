import type { Metadata } from 'next';

import './theme.css';

export const metadata: Metadata = {
  title: 'Los 60 segundos',
  description: 'Empujá el changuito, esquivá las góndolas y juntá productos en un minuto.',
};

export default function GameLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="chg-game-root" lang="es">
      {children}
    </div>
  );
}
