import type { Metadata } from 'next';

import { GameLang } from '../../components/game/GameLang';
import { gameCopy } from '../../lib/game/copy.ts';
import { GAME_TITLE } from '../../lib/game/title.ts';

import './theme.css';

const GAME_DESCRIPTION = gameCopy.lead;
const GAME_PAGE_URL = 'https://sol.changuito.me/game';
const GAME_OG_IMAGE = {
  url: 'https://sol.changuito.me/game/og.png',
  width: 1200,
  height: 630,
  alt: 'El monito empuja a Changuito con un carrito lleno, listo para jugar',
};

export const metadata: Metadata = {
  title: GAME_TITLE,
  description: GAME_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: 'Changuito',
    locale: 'es_AR',
    url: GAME_PAGE_URL,
    title: GAME_TITLE,
    description: GAME_DESCRIPTION,
    images: [GAME_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: GAME_TITLE,
    description: GAME_DESCRIPTION,
    images: [GAME_OG_IMAGE.url],
  },
};

export default function GameLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="chg-game-root" lang="es">
      <GameLang />
      {children}
    </div>
  );
}
