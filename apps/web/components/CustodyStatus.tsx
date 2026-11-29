'use client';

import { useEffect, useRef, useState } from 'react';

import type { Cart } from '@changuito/mcp/types';

import { cotoPayHeld, custodyLine, custodyLineText, devnetExplorerUrl, EXPLORER_COPY, LOCK_BUTTON_COPY, showCustodyLock, type CustodyStatus as CustodyRowStatus, type ShopChain } from '../lib/custody.ts';
import { inLang } from '../lib/lang.ts';
import { readSolanaLamports, readSolanaUsdcBase } from '../lib/solana-usdc-read.ts';
import { useWallet } from '../lib/use-wallet.ts';
import { useLang } from './LangProvider';

interface CustodyView {
  chain: ShopChain | null;
  configured: boolean;
  stellarEnabled: boolean;
  status: CustodyRowStatus | null;
  signature: string | null;
  lockAmount: string | null;
  usdcBase: string | null;
  solLamports: number | null;
  programId: string | null;
}

type ViewListener = (view: CustodyView | null) => void;

interface ViewRoom {
  cartId: string;
  solana: string;
  centavos: number;
  listeners: Set<ViewListener>;
  timer: ReturnType<typeof setInterval> | null;
  latest: CustodyView | null | undefined;
  onVisible: (() => void) | null;
  stopped: boolean;
}

/** One poll per cart and wallet. The card and the rail used to each run an 8s loop. */
const viewRooms = new Map<string, ViewRoom>();

function viewRoomKey(cartId: string, solana: string): string {
  return `${cartId}\n${solana}`;
}

function publishView(room: ViewRoom, view: CustodyView | null) {
  room.latest = view;
  for (const listener of room.listeners) listener(view);
}

async function loadViewRoom(room: ViewRoom) {
  if (room.stopped) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  const query = new URLSearchParams({ cartId: room.cartId, centavos: String(room.centavos) });
  if (room.solana) query.set('wallet', room.solana);
  try {
    const res = await fetch(`/api/custody/view?${query}`, { credentials: 'same-origin', cache: 'no-store' });
    const body = (await res.json()) as CustodyView;
    if (!res.ok || room.stopped) return;
    let usdcBase: string | null = null;
    let lamports: number | null = null;
    if (room.solana && body.chain === 'solana') {
      const base = await readSolanaUsdcBase(room.solana);
      usdcBase = base === null ? null : base.toString();
      lamports = await readSolanaLamports(room.solana);
    }
    if (room.stopped) return;
    publishView(room, { ...body, usdcBase, solLamports: lamports, programId: body.programId ?? null });
  } catch {
    if (!room.stopped) publishView(room, null);
  }
}

function releaseViewRoom(room: ViewRoom, listener: ViewListener) {
  room.listeners.delete(listener);
  if (room.listeners.size > 0) return;
  room.stopped = true;
  if (room.timer) clearInterval(room.timer);
  if (room.onVisible && typeof document !== 'undefined') document.removeEventListener('visibilitychange', room.onVisible);
  viewRooms.delete(viewRoomKey(room.cartId, room.solana));
}

export function useCustodyView(cart: Cart | null): CustodyView | null {
  const wallet = useWallet();
  const cartId = cart?.retailer === 'coto' ? cart.cartId : '';
  const centavos = cart?.total.centavos ?? 0;
  const solana = wallet.solanaAddress ?? '';
  const [view, setView] = useState<CustodyView | null>(null);

  useEffect(() => {
    if (!cartId) {
      setView(null);
      return;
    }
    const key = viewRoomKey(cartId, solana);
    let room = viewRooms.get(key);
    const created = !room;
    if (!room) {
      room = {
        cartId,
        solana,
        centavos,
        listeners: new Set(),
        timer: null,
        latest: undefined,
        onVisible: null,
        stopped: false,
      };
      viewRooms.set(key, room);
    } else {
      room.centavos = centavos;
      room.stopped = false;
    }
    const current = room;
    const onView: ViewListener = (next) => setView(next);
    current.listeners.add(onView);
    if (current.latest !== undefined) onView(current.latest);
    if (created) {
      void loadViewRoom(current);
      current.timer = setInterval(() => void loadViewRoom(current), 8000);
      current.onVisible = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') void loadViewRoom(current);
      };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', current.onVisible);
    }
    return () => releaseViewRoom(current, onView);
  }, [cartId, centavos, solana]);

  return cartId ? view : null;
}

export function custodyPayHeld(view: CustodyView | null, coto: boolean, locking = false): boolean {
  return cotoPayHeld({
    coto,
    chain: view?.chain ?? null,
    status: view?.status ?? null,
    locking,
  });
}

export function CustodyStatusLine({ cart, view, live, onRefunded }: {
  cart: Cart;
  view: CustodyView | null;
  live?: boolean;
  onRefunded?: () => void;
}) {
  const lang = useLang();
  const wallet = useWallet();
  const sent = useRef<string | null>(null);
  const line = view
    ? custodyLine({
        chain: view.chain,
        status: view.status,
        canSign: wallet.canSignSolana === true,
        solLamports: view.solLamports,
        stellarEnabled: view.stellarEnabled,
      })
    : { kind: 'none' as const };
  const text = custodyLineText(line, lang);
  const href =
    view?.signature && (line.kind === 'locked' || line.kind === 'settled' || line.kind === 'refunded')
      ? devnetExplorerUrl(view.signature)
      : null;

  useEffect(() => {
    if (!live || view?.status !== 'refunded' || !onRefunded) return;
    if (sent.current === cart.cartId) return;
    sent.current = cart.cartId;
    onRefunded();
  }, [cart.cartId, live, onRefunded, view?.status]);

  if (!text) return null;
  return (
    <p className="cart-warn" data-testid="custody-status" role="status">
      {text}
      {href ? (
        <>
          {' '}
          <a
            data-testid="custody-explorer"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center' }}
          >
            {inLang(lang, EXPLORER_COPY)}
          </a>
        </>
      ) : null}
    </p>
  );
}

export function CustodyLockButton({
  view,
  live,
  orderable,
  onLock,
  locking,
}: {
  view: CustodyView | null;
  live?: boolean;
  orderable?: boolean;
  onLock?: () => void;
  locking?: boolean;
}) {
  const lang = useLang();
  const wallet = useWallet();
  if (!live || !onLock || !view) return null;
  const show = showCustodyLock({
    configured: view.configured,
    orderable: orderable === true,
    chain: view.chain,
    canSign: wallet.canSignSolana === true,
    usdcBase: asBig(view.usdcBase),
    lockAmount: asBig(view.lockAmount),
    status: view.status,
  });
  if (!show) return null;
  return (
    <button
      type="button"
      className="btn"
      data-testid="custody-lock"
      style={{ minHeight: 44, minWidth: 44 }}
      disabled={locking === true}
      onClick={onLock}
    >
      {inLang(lang, LOCK_BUTTON_COPY)}
    </button>
  );
}

function asBig(value: string | null): bigint | null {
  if (!value || !/^\d+$/.test(value)) return null;
  return BigInt(value);
}
