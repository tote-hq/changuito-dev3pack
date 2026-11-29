'use client';

import { useLayoutEffect } from 'react';

/**
 * The game is written in Spanish. The server marks the document es when the
 * middleware says it is serving a game page; this covers the case where the
 * markup arrived another way, and puts the old value back when the page goes.
 */
export function GameLang() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const before = root.lang;
    root.lang = 'es';
    return () => {
      root.lang = before;
    };
  }, []);
  return null;
}
