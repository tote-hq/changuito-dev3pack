'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent as ReactTouchEvent } from 'react';

import { GAME_ASSETS } from '../../lib/game/assets.ts';
import { STEP_MS, isDirection, type Direction } from '../../lib/game/constants.ts';
import { SHOP_URL, gameCopy } from '../../lib/game/copy.ts';
import { applyMove, createRun, type Run } from '../../lib/game/engine.ts';
import { postGameMessage, type GamePrizeMessage } from '../../lib/game/messages.ts';
import { PRIZE_CATEGORIES, type PrizeCategoryId } from '../../lib/game/prizes.ts';
import type { GhostTape } from '../../lib/game/store.ts';
import { toStateJson } from '../../lib/game/view.ts';

interface AheadLane {
  lane: number;
  kind: 'empty' | 'obstacle' | 'product';
  name?: string;
  points?: number;
}

interface AheadRow {
  distance: number;
  lanes: AheadLane[];
}

interface GameView {
  status: 'playing' | 'finished' | 'crashed';
  gameId: string;
  seed: string;
  step: number;
  secondsLeft: number;
  lane: number;
  score: number;
  gathered: number;
  beatRival: boolean;
  ahead: AheadRow[];
  lastPickup: { points: number } | null;
  rival: { present: boolean; house: boolean; lane: number | null; score: number; finalScore: number };
  apiKey?: string;
  replay?: string[];
}

function pickupOf(json: Record<string, unknown>): { points: number } | null {
  const raw = json.lastPickup;
  if (!raw || typeof raw !== 'object') return null;
  const points = (raw as { points?: unknown }).points;
  return typeof points === 'number' && points > 0 ? { points } : null;
}

function asView(json: Record<string, unknown>): GameView {
  const rival = (json.rival ?? {}) as GameView['rival'];
  return {
    status: json.status === 'crashed' || json.status === 'finished' ? json.status : 'playing',
    gameId: String(json.gameId ?? ''),
    seed: String(json.seed ?? ''),
    step: Number(json.step ?? 0),
    secondsLeft: Number(json.secondsLeft ?? 60),
    lane: Number(json.lane ?? 1),
    score: Number(json.score ?? 0),
    gathered: Number(json.gathered ?? json.score ?? 0),
    beatRival: json.beatRival === true,
    ahead: Array.isArray(json.ahead) ? (json.ahead as AheadRow[]) : [],
    lastPickup: pickupOf(json),
    rival: {
      present: rival.present === true,
      house: rival.house === true,
      lane: typeof rival.lane === 'number' ? rival.lane : null,
      score: Number(rival.score ?? 0),
      finalScore: Number(rival.finalScore ?? 0),
    },
    apiKey: typeof json.apiKey === 'string' ? json.apiKey : undefined,
    replay: Array.isArray(json.replay) ? (json.replay as string[]) : undefined,
  };
}

function aisleNumber(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 100 + ((h >>> 0) % 900);
}

function useScale(): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const apply = () => setScale(Math.min(1, window.innerWidth / 1080, window.innerHeight / 810));
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, []);
  return scale;
}

/** 0 at the start of a step, 1 as the next one arrives. The world uses it to slide instead of jumping. */
function useRoll(step: number, playing: boolean, reduced: boolean): number {
  const start = useRef(0);
  const [roll, setRoll] = useState(0);
  const [clock, setClock] = useState(step);
  if (playing && !reduced && clock !== step) {
    start.current = performance.now();
    setClock(step);
    setRoll(0);
  }
  useEffect(() => {
    if (!playing || reduced) return;
    start.current = performance.now();
    let frame = 0;
    let alive = true;
    const loop = (now: number) => {
      if (!alive) return;
      setRoll(Math.min(1, (now - start.current) / STEP_MS));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [step, playing, reduced]);
  if (!playing || reduced) return 0;
  return roll;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduced(media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);
  return reduced;
}

function Arrow({ dir }: { dir: 'left' | 'right' }) {
  const d = dir === 'left' ? 'M7.6 2.2 3.3 6l4.3 3.8' : 'M4.4 2.2 8.7 6l-4.3 3.8';
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function YerbaIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <rect x="6" y="4" width="14" height="18" rx="2" fill="#4E6A48" />
      <rect x="6" y="10" width="14" height="6" fill="#F4B942" />
      <rect x="8" y="6" width="10" height="3" rx="1" fill="#FAFAF7" opacity="0.7" />
      <circle cx="13" cy="13" r="1.6" fill="#2A1A14" />
    </svg>
  );
}

function JuiceIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <rect x="4" y="6" width="10" height="15" rx="2" fill="#E07A5F" />
      <rect x="6" y="8" width="6" height="5" rx="1" fill="#FAFAF7" opacity="0.8" />
      <rect x="13" y="4" width="9" height="18" rx="4" fill="#4E6A48" />
      <circle cx="17.5" cy="10" r="1.4" fill="#FAFAF7" />
    </svg>
  );
}

function ItemIcon({ name }: { name?: string }) {
  const key = (name ?? '').toLowerCase();
  if (key.includes('yerba')) {
    return (
      <svg className="item-svg" viewBox="0 0 44 44" aria-hidden="true">
        <rect x="12" y="8" width="20" height="28" rx="3" fill="#4E6A48" stroke="#2A1A14" strokeWidth="1.5" />
        <rect x="12" y="18" width="20" height="8" fill="#F4B942" />
        <rect x="15" y="11" width="14" height="5" rx="1.5" fill="#FAFAF7" opacity="0.75" />
      </svg>
    );
  }
  if (key.includes('pan')) {
    return (
      <svg className="item-svg" viewBox="0 0 44 44" aria-hidden="true">
        <ellipse cx="22" cy="26" rx="16" ry="10" fill="#E6C27A" stroke="#C9A056" strokeWidth="1.5" />
        <path d="M10 26c3-6 8-8 12-8s9 2 12 8" fill="#F3D59A" />
      </svg>
    );
  }
  if (key.includes('huevo') || key.includes('leche') || key.includes('queso')) {
    return (
      <svg className="item-svg" viewBox="0 0 44 44" aria-hidden="true">
        <rect x="14" y="10" width="16" height="26" rx="3" fill="#FAFAF7" stroke="#C9B8A0" strokeWidth="1.5" />
        <rect x="16" y="14" width="12" height="8" rx="1.5" fill="#6B8A62" />
        <rect x="17" y="7" width="10" height="5" rx="1.5" fill="#E8DFC8" />
      </svg>
    );
  }
  if (key.includes('tomate') || key.includes('jugo') || key.includes('naranja')) {
    return (
      <svg className="item-svg" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="18" cy="26" r="8" fill="#E07A5F" />
        <circle cx="26" cy="24" r="8" fill="#E07A5F" />
        <ellipse cx="28" cy="14" rx="5" ry="3" fill="#6B8A62" />
      </svg>
    );
  }
  return (
    <svg className="item-svg" viewBox="0 0 44 44" aria-hidden="true">
      <rect x="17" y="8" width="10" height="6" rx="2" fill="#8A6D4E" />
      <path d="M14 16h16l-2 20H16z" fill="#6B8A62" />
      <path d="M16 22h12l-1 10H17z" fill="#4E6A48" />
      <circle cx="22" cy="28" r="3" fill="#F4B942" opacity="0.8" />
    </svg>
  );
}

function ObstacleGraphic({ variant }: { variant: number }) {
  if (variant % 3 === 0) {
    return (
      <>
        <div className="cone" />
        <div className="puddle" />
      </>
    );
  }
  if (variant % 3 === 1) {
    return (
      <div className="stack">
        <div className="crate" />
        <div className="crate small" />
      </div>
    );
  }
  return (
    <div className="gondola-end">
      <div className="gondola-face">
        <span className="can" />
        <span className="can yellow" />
        <span className="jar" />
      </div>
      <div className="gondola-stripe" />
    </div>
  );
}

const SHELF_LEFT = [
  ['can', 'box', 'can green', 'jar'],
  ['bottle', 'bag', 'can yellow', 'box'],
  ['can green', 'jar', 'can', 'bottle'],
  ['box', 'can yellow', 'bag', 'can'],
  ['jar', 'bottle', 'can green', 'box'],
];
const SHELF_RIGHT = [
  ['bag', 'can', 'box', 'can yellow'],
  ['jar', 'bottle', 'can green', 'box'],
  ['can yellow', 'bag', 'can', 'jar'],
  ['bottle', 'box', 'can green', 'can'],
  ['can', 'jar', 'bag', 'can yellow'],
];

function Shelf({ side }: { side: 'left' | 'right' }) {
  const rows = side === 'left' ? SHELF_LEFT : SHELF_RIGHT;
  return (
    <div className={`shelf ${side}`} aria-hidden="true">
      {rows.map((row, index) => (
        <div className="shelf-row" key={index}>
          {row.map((kind, item) => (
            <span className={kind} key={item} />
          ))}
        </div>
      ))}
    </div>
  );
}

function Floor() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="floor-svg" viewBox="0 0 1000 640" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#B7C9A4" />
          <stop offset="16%" stopColor="#D4C59A" />
          <stop offset="55%" stopColor="#E8D9B4" />
          <stop offset="100%" stopColor="#D6C396" />
        </linearGradient>
        <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A8C08F" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#A8C08F" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="1000" height="640" fill={`url(#${id}-floor)`} />
      <rect width="1000" height="140" fill={`url(#${id}-fade)`} />
      <g className="floor-wide">
        <polygon points="355,0 70,640 330,640 395,0" fill="#EDE3C4" opacity="0.45" />
        <polygon points="395,0 330,640 670,640 605,0" fill="#F3EBD0" opacity="0.55" />
        <polygon points="605,0 670,640 930,640 645,0" fill="#EDE3C4" opacity="0.45" />
        <line x1="395" y1="8" x2="330" y2="640" stroke="#2A1A14" strokeOpacity="0.14" strokeWidth="3" />
        <line x1="500" y1="8" x2="500" y2="640" stroke="#F4B942" strokeOpacity="0.55" strokeWidth="5" />
        <line x1="605" y1="8" x2="670" y2="640" stroke="#2A1A14" strokeOpacity="0.14" strokeWidth="3" />
      </g>
      <g className="floor-tall">
        <polygon points="340,0 80,640 360,640 447,0" fill="#EDE3C4" opacity="0.45" />
        <polygon points="447,0 360,640 640,640 553,0" fill="#F3EBD0" opacity="0.55" />
        <polygon points="553,0 640,640 920,640 660,0" fill="#EDE3C4" opacity="0.45" />
        <line x1="447" y1="8" x2="360" y2="640" stroke="#2A1A14" strokeOpacity="0.2" strokeWidth="4" />
        <line x1="553" y1="8" x2="640" y2="640" stroke="#2A1A14" strokeOpacity="0.2" strokeWidth="4" />
      </g>
    </svg>
  );
}

function spot(lane: number, distance: number): CSSProperties {
  const d = Math.max(distance, 0);
  const far = Math.min(Math.max(d - 1, 0), 5) / 5;
  const close = Math.min(Math.max(1 - d, 0), 1);
  const spread = 16 - far * 6 + close * 10;
  const offset = (lane - 1) * spread;
  const y = 52 - far * 44 + close * 36;
  const scale = (1 - far * 0.3 + close * 0.2).toFixed(3);
  const opacity = d < 0.4 ? Math.max(0, d / 0.4) : 1;
  return {
    left: `calc(50% + ${offset}% * var(--lane-k, 1))`,
    top: `${y}%`,
    transform: `translateX(-50%) scale(${scale})`,
    transformOrigin: 'center bottom',
    opacity,
    zIndex: 4 + Math.round((1 - far) * 4),
  };
}

function nextCue(view: GameView, aimLane: number): { tone: 'danger' | 'grab' | 'clear'; text: string } {
  const row = view.ahead.find((item) => item.distance === 1) ?? view.ahead[0];
  const cell = row?.lanes.find((item) => item.lane === aimLane);
  if (!cell || cell.kind === 'empty') return { tone: 'clear', text: gameCopy.callClear };
  if (cell.kind === 'obstacle') return { tone: 'danger', text: gameCopy.callDanger };
  return { tone: 'grab', text: gameCopy.callGrab(cell.points ?? 0) };
}

function laneLeft(lane: number, ahead: boolean): string {
  const spread = ahead ? 12 : 16;
  return `calc(50% + ${(lane - 1) * spread}% * var(--lane-k, 1))`;
}

function Header({ onClose, showClose = true }: { onClose: () => void; showClose?: boolean }) {
  return (
    <header className="header">
      <img className="wordmark" src={GAME_ASSETS.wordmark} alt="Changuito" />
      <span className="badge">{gameCopy.badge}</span>
      {showClose ? (
        <button type="button" className="close" aria-label={gameCopy.close} onClick={onClose}>
          ×
        </button>
      ) : null}
    </header>
  );
}

function Shell({ scale, screen, headless = false, children }: { scale: number; screen: string; headless?: boolean; children: ReactNode }) {
  return (
    <div className="stage-fit" style={{ transform: `scale(${scale})` }} data-testid="game-screen" data-screen={screen}>
      <div className="stage">
        <div className={headless ? 'modal is-headless' : 'modal'}>{children}</div>
      </div>
    </div>
  );
}

function Aisle({
  view,
  aimLane,
  roll,
  rolling,
  lean,
  reduced,
  interactive,
  onLeft,
  onRight,
  onHoldLeft,
  onHoldRight,
  onRelease,
  onTouchStart,
  onTouchEnd,
  aisleRef,
}: {
  aisleRef?: React.Ref<HTMLDivElement>;
  view: GameView;
  aimLane: number;
  roll: number;
  rolling: boolean;
  lean: '' | 'left' | 'right';
  reduced: boolean;
  interactive: boolean;
  onLeft: () => void;
  onRight: () => void;
  onHoldLeft: () => void;
  onHoldRight: () => void;
  onRelease: () => void;
  onTouchStart: (event: ReactTouchEvent<HTMLDivElement>) => void;
  onTouchEnd: (event: ReactTouchEvent<HTMLDivElement>) => void;
}) {
  const sprite = reduced ? GAME_ASSETS.playerIdle : GAME_ASSETS.player;
  const playerClass = lean === 'left' ? 'actor player lean-left' : lean === 'right' ? 'actor player lean-right' : 'actor player';
  return (
    <>
      <div className="hud">
        <p className="timer" data-testid="game-time">{gameCopy.clock(view.secondsLeft)}</p>
        <div className="scores">
          <span className="score-pill you is-pop" key={view.score} data-testid="game-score">{gameCopy.youScore(view.score)}</span>
          <span className="score-pill rival" data-testid="game-rival">{view.rival.present ? (view.rival.house ? gameCopy.houseScore(view.rival.score) : gameCopy.rivalScore(view.rival.score)) : gameCopy.rivalNoneShort}</span>
        </div>
        <span className="aisle-tag">{gameCopy.aisle(aisleNumber(view.seed))}</span>
      </div>
      {interactive ? (
        <p className={`play-call ${nextCue(view, aimLane).tone}`} data-testid="game-call">
          {nextCue(view, aimLane).text}
        </p>
      ) : null}
      <div
        className={rolling ? 'aisle is-rolling' : 'aisle'}
        role="group"
        aria-label={gameCopy.aisle(aisleNumber(view.seed))}
        data-testid="game-aisle"
        ref={aisleRef}
        tabIndex={-1}
        data-player-lane={view.lane}
        data-step={view.step}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <Floor />
        <div className="lane-dashes" aria-hidden="true" />
        <Shelf side="left" />
        <Shelf side="right" />
        {view.ahead.map((row) =>
          row.lanes.map((cell) => {
            if (cell.kind === 'empty') return null;
            const along = rolling ? row.distance - roll : row.distance;
            const style = spot(cell.lane, along);
            const mark = view.step + row.distance;
            const hot = row.distance === 1 && cell.lane === aimLane ? ' is-next' : '';
            if (cell.kind === 'product') {
              return (
                <div className={`collect${hot}`} style={style} key={`p-${mark}-${cell.lane}`} data-kind="product" data-lane={cell.lane} data-distance={row.distance} data-points={cell.points ?? 0}>
                  <span className="pop">+{cell.points ?? 0}</span>
                  <ItemIcon name={cell.name} />
                </div>
              );
            }
            return (
              <div className={`obstacle${hot}`} style={style} key={`o-${mark}-${cell.lane}`} data-kind="obstacle" data-lane={cell.lane} data-distance={row.distance}>
                <ObstacleGraphic variant={mark + cell.lane} />
              </div>
            );
          }),
        )}
        {view.rival.present && view.rival.lane !== null ? (
          <div className="actor ghost" style={{ left: laneLeft(view.rival.lane, true) }}>
            <span className="tag rival">{gameCopy.rivalTag}</span>
            <img className="sprite" src={GAME_ASSETS.ghost} alt="" />
            <span className="ghost-dash" />
          </div>
        ) : null}
        <div className={playerClass} style={{ left: laneLeft(aimLane, false) }}>
          <span className="tag">{gameCopy.youTag}</span>
          {view.lastPickup && rolling ? <span className="pickup-float" key={view.step}>+{view.lastPickup.points}</span> : null}
          <img className="sprite" src={sprite} alt="" />
          <span className="ring" />
        </div>
      </div>
      {interactive ? (
        <>
        <p className="how-to">
          <span className="how-desk">{gameCopy.howTo}</span>
          <span className="how-touch">{gameCopy.howToTouch}</span>
        </p>
        <div className="controls">
          <button type="button" className="ctrl left" data-testid="game-left" aria-keyshortcuts="ArrowLeft" onClick={onLeft} onPointerDown={onHoldLeft} onPointerUp={onRelease} onPointerCancel={onRelease}>
            <span className="keycap"><Arrow dir="left" /></span>
            {gameCopy.left}
          </button>
          <p className="status-note">{gameCopy.crashNote}</p>
          <button type="button" className="ctrl right" data-testid="game-right" aria-keyshortcuts="ArrowRight" onClick={onRight} onPointerDown={onHoldRight} onPointerUp={onRelease} onPointerCancel={onRelease}>
            {gameCopy.right}
            <span className="keycap"><Arrow dir="right" /></span>
          </button>
        </div>
        </>
      ) : (
        <p className="status-note">{gameCopy.watching}</p>
      )}
    </>
  );
}

export interface InitialGhost {
  seed: string;
  present: boolean;
  score: number;
  house?: boolean;
}

export function PlayRunner({
  seed,
  embed,
  host,
  initialGhost,
}: {
  seed?: string;
  embed?: boolean;
  host?: string;
  initialGhost?: InitialGhost;
}) {
  // Framed by the shop the page keeps its close button, which is the shop's only
  // way to dismiss it. Framed by the arena the parent owns the chrome.
  const headless = Boolean(embed) && host !== 'shop';
  const scale = useScale();
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<'intro' | 'loading' | 'playing' | 'over' | 'error'>('intro');
  const [aimLane, setAimLane] = useState(1);
  const [lean, setLean] = useState<'' | 'left' | 'right'>('');
  const leanTimer = useRef(0);
  const [view, setView] = useState<GameView | null>(null);
  const roll = useRoll(view?.step ?? 0, phase === 'playing', reduced);
  const [verified, setVerified] = useState(false);
  const [category, setCategory] = useState<PrizeCategoryId>('yerba');
  const [previewSeed, setPreviewSeed] = useState(initialGhost?.seed ?? seed ?? '');
  const [previewScore, setPreviewScore] = useState(initialGhost?.score ?? 0);
  const [previewPresent, setPreviewPresent] = useState(initialGhost?.present ?? false);
  const [previewHouse, setPreviewHouse] = useState(initialGhost?.house === true);
  const [live, setLive] = useState('');
  const [announce, setAnnounce] = useState('');
  const aisleEl = useRef<HTMLDivElement | null>(null);
  const resultEl = useRef<HTMLHeadingElement | null>(null);
  const startEl = useRef<HTMLHeadingElement | null>(null);
  const milestone = useRef({ hundreds: 0, passed: false });
  const held = useRef<Direction>('stay');
  const starting = useRef(false);
  const queued = useRef<Direction | null>(null);
  const touchX = useRef<number | null>(null);
  const runRef = useRef<Run | null>(null);
  const tapeRef = useRef<GhostTape | null>(null);
  const metaRef = useRef({ gameId: '', seed: seed ?? '', apiKey: '' });

  useEffect(() => {
    if (!embed) return;
    postGameMessage({
      type: 'changuito:game',
      event: 'ready',
      verified: false,
      gameId: '',
      seed: seed ?? '',
      score: 0,
      status: 'playing',
      prize: null,
    });
  }, [embed, seed]);

  useEffect(() => {
    const query = seed ? `?seed=${encodeURIComponent(seed)}` : '';
    let stop = false;
    void fetch(`/api/game/ghost${query}`, { headers: { accept: 'application/json' } })
      .then((res) => res.json())
      .then((json: { seed?: string; score?: number; present?: boolean; house?: boolean }) => {
        if (stop) return;
        if (typeof json.seed === 'string') setPreviewSeed(json.seed);
        setPreviewScore(json.present ? Number(json.score ?? 0) : 0);
        setPreviewPresent(Boolean(json.present));
        setPreviewHouse(json.present === true && json.house === true);
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [seed]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const down = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        held.current = 'left';
        shift('left');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        held.current = 'right';
        shift('right');
      }
    };
    const up = (event: KeyboardEvent) => {
      if ((event.key === 'ArrowLeft' && held.current === 'left') || (event.key === 'ArrowRight' && held.current === 'right')) {
        held.current = 'stay';
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'playing') return;
    let timer = 0;
    let stopped = false;
    const tick = () => {
      const run = runRef.current;
      if (!run || stopped || run.status !== 'playing') return;
      const direction = queued.current ?? held.current;
      queued.current = null;
      const next = applyMove(run, direction);
      runRef.current = next;
      setAimLane(next.lane);
      setView(asView(toStateJson(next, tapeRef.current, metaRef.current)));
      if (next.status === 'playing') {
        timer = window.setTimeout(tick, STEP_MS);
        return;
      }
      setPhase('over');
      setLive(next.status === 'crashed' ? gameCopy.crashedLive : next.score > (tapeRef.current ? replayScore(tapeRef.current) : -1) ? gameCopy.winBadge : gameCopy.behind);
      void finish(next);
    };
    timer = window.setTimeout(tick, STEP_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [phase]);

  // Screen readers get a few milestones, not a line for every pickup.
  useEffect(() => {
    if (phase !== 'playing' || !view) {
      if (phase !== 'playing') milestone.current = { hundreds: 0, passed: false };
      return;
    }
    const m = milestone.current;
    if (view.rival.present && !m.passed && view.score > view.rival.finalScore) {
      m.passed = true;
      setAnnounce(gameCopy.passedRival);
      return;
    }
    const hundreds = Math.floor(view.score / 100);
    if (hundreds > m.hundreds) setAnnounce(gameCopy.milestone(view.score));
    m.hundreds = hundreds;
  }, [view, phase]);

  // Focus follows the screen: into the aisle when the run opens, onto the result
  // headline when it ends, and back to the title when they start over.
  const returned = useRef(false);
  useEffect(() => {
    if (phase === 'playing') aisleEl.current?.focus({ preventScroll: true });
    else if (phase === 'over') resultEl.current?.focus({ preventScroll: true });
    else if (phase === 'intro' && returned.current) startEl.current?.focus({ preventScroll: true });
  }, [phase]);

  function chosenPrize(): GamePrizeMessage {
    const row = PRIZE_CATEGORIES.find((item) => item.id === category) ?? PRIZE_CATEGORIES[0];
    return { id: row.id, name: row.askName, sku: row.sku, priceArs: row.priceArs, points: view?.score ?? 0 };
  }

  function report(shown: GameView, ok: boolean) {
    postGameMessage({
      type: 'changuito:game',
      event: shown.status === 'crashed' ? 'crashed' : 'finished',
      verified: ok,
      gameId: shown.gameId,
      seed: shown.seed,
      score: shown.score,
      status: shown.status === 'playing' ? 'finished' : shown.status,
      prize: ok && shown.beatRival ? { ...chosenPrize(), points: shown.score } : null,
    });
  }

  async function finish(run: Run) {
    const meta = metaRef.current;
    try {
      const res = await fetch('/api/game/finish', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${meta.apiKey}`,
        },
        body: JSON.stringify({ moves: run.moves }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setVerified(false);
        report(asView({ ...json, status: run.status, score: run.score, gameId: meta.gameId, seed: meta.seed }), false);
        return;
      }
      const official = asView(json);
      setView(official);
      setVerified(true);
      report(official, true);
    } catch {
      setVerified(false);
    }
  }

  async function begin() {
    if (starting.current) return;
    starting.current = true;
    setPhase('loading');
    setVerified(false);
    setLive('');
    try {
      const res = await fetch('/api/game/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(seed ? { seed } : {}),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok || typeof json.apiKey !== 'string') {
        starting.current = false;
        setPhase('error');
        return;
      }
      const opened = asView(json);
      const moves = (opened.replay ?? []).filter(isDirection);
      const tape: GhostTape | null = moves.length
        ? { seed: opened.seed, score: opened.rival.finalScore, moves, gameId: 'replay', house: opened.rival.house }
        : null;
      metaRef.current = { gameId: opened.gameId, seed: opened.seed, apiKey: opened.apiKey ?? '' };
      tapeRef.current = tape;
      const run = createRun(opened.seed);
      runRef.current = run;
      held.current = 'stay';
      setAimLane(1);
      setPreviewSeed(opened.seed);
      setPreviewScore(opened.rival.finalScore);
      setPreviewHouse(opened.rival.house);
      setView(asView(toStateJson(run, tape, metaRef.current)));
      setPhase('playing');
    } catch {
      starting.current = false;
      setPhase('error');
    }
  }

  function shift(dir: Direction) {
    const run = runRef.current;
    if (!run || run.status !== 'playing') return;
    const delta = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const target = Math.max(0, Math.min(2, run.lane + delta));
    queued.current = target < run.lane ? 'left' : target > run.lane ? 'right' : 'stay';
    setAimLane(target);
    if (dir === 'left' || dir === 'right') {
      setLean(dir);
      window.clearTimeout(leanTimer.current);
      leanTimer.current = window.setTimeout(() => setLean(''), 320);
    }
  }

  function close() {
    postGameMessage({
      type: 'changuito:game',
      event: 'close',
      verified: false,
      gameId: metaRef.current.gameId,
      seed: metaRef.current.seed,
      score: view?.score ?? 0,
      status: 'playing',
      prize: null,
    });
    if (!embed && phase !== 'intro') {
      setPhase('intro');
      setView(null);
    }
  }

  /** Framed in the shop: the parent closes the game and goes on to the cart step. */
  function goShop() {
    postGameMessage({
      type: 'changuito:game',
      event: 'go-shop',
      verified,
      gameId: view?.gameId ?? '',
      seed: view?.seed ?? previewSeed,
      score: view?.score ?? 0,
      status: view?.status === 'crashed' ? 'crashed' : 'finished',
      prize: won ? chosenPrize() : null,
    });
  }

  const number = aisleNumber(previewSeed || view?.seed || 'dia');
  const cat = PRIZE_CATEGORIES.find((item) => item.id === category) ?? PRIZE_CATEGORIES[0];
  const won = phase === 'over' && view?.status === 'finished' && view.beatRival;

  if (phase === 'playing' || (phase === 'loading' && view)) {
    return (
      <Shell scale={scale} screen="play" headless={headless}>
        {headless ? null : <Header onClose={close} />}
        <div className="body body-play">
          <p className="sr-only" aria-live="polite" data-testid="game-announce">{announce}</p>
          {view ? (
            <Aisle
              aisleRef={aisleEl}
              view={view}
              aimLane={aimLane}
              roll={roll}
              rolling={phase === 'playing' && !reduced}
              lean={lean}
              reduced={reduced}
              interactive
              onLeft={() => shift('left')}
              onRight={() => shift('right')}
              onHoldLeft={() => { held.current = 'left'; shift('left'); }}
              onHoldRight={() => { held.current = 'right'; shift('right'); }}
              onRelease={() => { held.current = 'stay'; }}
              onTouchStart={(event) => { touchX.current = event.changedTouches[0]?.clientX ?? null; }}
              onTouchEnd={(event) => {
                const start = touchX.current;
                const end = event.changedTouches[0]?.clientX;
                touchX.current = null;
                if (start == null || end == null) return;
                const delta = end - start;
                if (delta > 36) shift('right');
                else if (delta < -36) shift('left');
                else {
                  // A short tap steers toward the side of the aisle that was touched.
                  const box = event.currentTarget.getBoundingClientRect();
                  shift(end < box.left + box.width / 2 ? 'left' : 'right');
                }
              }}
            />
          ) : null}
        </div>
      </Shell>
    );
  }

  if (phase === 'over' && view) {
    const crashed = view.status === 'crashed';
    // The server scores a crash as 0, so that is what the screen says.
    const mine = crashed ? 0 : view.score;
    const rivalPresent = view.rival.present;
    const theirs = rivalPresent ? view.rival.finalScore : 0;
    const missing = Math.max(1, theirs - mine + 1);
    const headline = won ? gameCopy.winBadge : crashed ? gameCopy.loseCrashTitle : gameCopy.loseBehindTitle;
    const lead = won ? gameCopy.winLead(mine) : crashed ? gameCopy.loseCrashLead : gameCopy.loseBehindLead(missing);
    const youLead = won || (!crashed && mine >= theirs);
    return (
      <div className="result" data-testid="game-screen" data-screen={won ? 'win' : 'end'}>
        <div className={headless ? 'result-inner is-headless' : 'result-inner'}>
          {headless ? null : <Header onClose={close} />}
          <div className="result-body">
            <p className="sr-only" aria-live="polite" data-testid="game-live">{live}</p>
            <h1 className="result-game">{gameCopy.title}</h1>
            <section className={won ? 'result-hero is-win' : 'result-hero is-lose'}>
              <img
                className="result-mascot"
                src={won ? GAME_ASSETS.win : GAME_ASSETS.playerIdle}
                alt={won ? 'Changuito y el monito festejando' : ''}
                data-testid="game-win-art"
              />
              <span className="result-chip">{won ? gameCopy.won : gameCopy.loseKicker}</span>
              <h2 className="result-title" ref={resultEl} tabIndex={-1}>{headline}</h2>
              <p className="result-lead">{lead}</p>
            </section>
            <div className="result-vs">
              <div className={youLead ? 'score-card is-lead' : 'score-card'}>
                <div className="who">{gameCopy.youTag}</div>
                <div className="pts" data-testid="game-score">{gameCopy.pts(mine)}</div>
                {crashed ? <div className="aisle-mini">{gameCopy.crashed}</div> : null}
              </div>
              <span className="vs-chip" aria-hidden="true">{gameCopy.vs}</span>
              <div className={youLead ? 'score-card' : 'score-card is-ahead'}>
                <div className="who">{gameCopy.rivalTag}</div>
                <div className="pts" data-testid="game-rival">{rivalPresent ? gameCopy.pts(theirs) : gameCopy.rivalNone}</div>
                {rivalPresent && view.rival.house ? <div className="aisle-mini house-note" data-testid="game-house">{gameCopy.houseTag}</div> : null}
                <div className="aisle-mini">{gameCopy.aisle(aisleNumber(view.seed))}</div>
              </div>
            </div>
            {won ? (
              <div className="result-prize">
                <div className="reward-icon" aria-hidden="true">{cat.id === 'yerba' ? <YerbaIcon size={34} /> : <JuiceIcon size={34} />}</div>
                <div>
                  <div className="reward-kicker">{gameCopy.rewardKicker} · {cat.kicker}</div>
                  <div className="reward-title">{cat.headline}</div>
                  <div className="reward-copy">{cat.body}</div>
                </div>
              </div>
            ) : null}
            {!verified ? <p className="alert" role="alert">{gameCopy.saveFail}</p> : null}
          </div>
          <div className="result-actions">
            {embed ? (
              <button type="button" className="cta wide" data-testid="game-go-shop" onClick={goShop}>
                {gameCopy.goShop}
              </button>
            ) : (
              <a className="cta wide" data-testid="game-go-shop" href={SHOP_URL}>
                {gameCopy.goShop}
              </a>
            )}
            <button type="button" className="btn-again" data-testid="game-again" onClick={() => { starting.current = false; returned.current = true; setPhase('intro'); setView(null); }}>
              {gameCopy.another}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Shell scale={scale} screen="start" headless={headless}>
      {headless ? null : <Header onClose={close} showClose={embed} />}
      <div className="body body-start">
        <h1 ref={startEl} tabIndex={-1}>{gameCopy.title}</h1>
        <p className="subtitle">{gameCopy.lead}</p>
        {phase === 'error' ? <p className="alert" role="alert">{gameCopy.openFail}</p> : null}
        {phase === 'loading' ? <p className="status-note" role="status">{gameCopy.loading}</p> : null}
        <div className="hero-row">
          <div className="mascot-wrap">
            <img className="mascot" src={GAME_ASSETS.playerIdle} alt="El monito empuja a Changuito, listo para la partida" />
          </div>
          <div>
            <div className="rival-card">
              <div className="rival-label" data-testid="game-rival-label">{previewPresent && previewHouse ? gameCopy.houseCard : gameCopy.challenge}</div>
              <div className="rival-score" data-testid="game-rival">{previewPresent ? gameCopy.rivalScore(previewScore) : gameCopy.rivalNoneTitle}</div>
              <div className="rival-meta">{previewPresent ? (previewHouse ? gameCopy.houseMeta(number) : gameCopy.aisleMeta(number)) : gameCopy.aisleOpen(number)}</div>
            </div>
            <div className="picker-block">
              <div className="picker-label">{gameCopy.pick}</div>
              <div className="pills">
                {PRIZE_CATEGORIES.map((item) => {
                  const selected = item.id === category;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={selected ? 'pill selected' : 'pill'}
                      aria-pressed={selected}
                      onClick={() => setCategory(item.id)}
                    >
                      <span className="pill-icon">{item.id === 'yerba' ? <YerbaIcon /> : <JuiceIcon />}</span>
                      <span>
                        <span className="pill-text">{item.title}</span>
                        <span className="pill-sub">{selected ? item.selected : item.idle}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <div className="cta-wrap">
          <button type="button" className="cta" data-testid="game-play" disabled={phase === 'loading'} onClick={() => void begin()}>
            {gameCopy.play}
          </button>
          <div className="hint">
            {gameCopy.arrows}
            <span className="keycap"><Arrow dir="left" /></span>
            <span className="keycap"><Arrow dir="right" /></span>
          </div>
        </div>
      </div>
    </Shell>
  );
}

function replayScore(tape: GhostTape): number {
  return tape.score;
}

export function WatchRunner({ gameId }: { gameId: string }) {
  const scale = useScale();
  const reduced = useReducedMotion();
  const [view, setView] = useState<GameView | null>(null);
  const [missing, setMissing] = useState(false);
  const roll = useRoll(view?.step ?? 0, view?.status === 'playing', reduced);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    let misses = 0;
    const tick = async () => {
      if (stopped) return;
      try {
        const res = await fetch(`/api/game/state?gameId=${encodeURIComponent(gameId)}`, {
          cache: 'no-store',
          headers: { accept: 'application/json' },
        });
        if (stopped) return;
        if (res.status === 404) {
          misses += 1;
          setMissing(true);
          // A run that is not there after a few tries is not coming. Stop asking.
          if (misses >= 4) return;
        } else if (res.ok) {
          misses = 0;
          setMissing(false);
          setView(asView((await res.json()) as Record<string, unknown>));
        }
      } catch {
        // The next poll retries.
      }
      if (!stopped) timer = window.setTimeout(() => void tick(), STEP_MS);
    };
    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [gameId]);

  return (
    <Shell scale={scale} screen="watch">
      <Header onClose={() => {}} />
      <div className="body body-play">
        {missing ? <p className="alert" role="alert">{gameCopy.watchMissing}</p> : null}
        {view ? (
          <Aisle
            view={view}
            aimLane={view.lane}
            roll={roll}
            rolling={view.status === 'playing' && !reduced}
            lean=""
            reduced={reduced}
            interactive={false}
            onLeft={() => {}}
            onRight={() => {}}
            onHoldLeft={() => {}}
            onHoldRight={() => {}}
            onRelease={() => {}}
            onTouchStart={() => {}}
            onTouchEnd={() => {}}
          />
        ) : null}
      </div>
    </Shell>
  );
}
