'use client';

import { useEffect, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';

import { GAME_ASSETS } from '../../lib/game/assets.ts';
import { STEP_MS, isDirection, type Direction } from '../../lib/game/constants.ts';
import { gameCopy } from '../../lib/game/copy.ts';
import { applyMove, createRun, type Run } from '../../lib/game/engine.ts';
import { postGameMessage, type GamePrizeMessage } from '../../lib/game/messages.ts';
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
  beatRival: boolean;
  hint: string;
  ahead: AheadRow[];
  lastPickup: { name: string; points: number } | null;
  rival: {
    present: boolean;
    lane: number | null;
    score: number;
    finalScore: number;
    status: string;
  };
  prize: {
    unlocked: GamePrizeMessage | null;
    next: { name: string; pointsToGo: number } | null;
  };
  apiKey?: string;
  replay?: string[];
}

function asView(json: Record<string, unknown>): GameView {
  const rival = (json.rival ?? {}) as GameView['rival'];
  const prize = (json.prize ?? {}) as GameView['prize'];
  return {
    status: json.status === 'crashed' || json.status === 'finished' ? json.status : 'playing',
    gameId: String(json.gameId ?? ''),
    seed: String(json.seed ?? ''),
    step: Number(json.step ?? 0),
    secondsLeft: Number(json.secondsLeft ?? 0),
    lane: Number(json.lane ?? 1),
    score: Number(json.score ?? 0),
    beatRival: json.beatRival === true,
    hint: String(json.hint ?? ''),
    ahead: Array.isArray(json.ahead) ? (json.ahead as AheadRow[]) : [],
    lastPickup: (json.lastPickup as GameView['lastPickup']) ?? null,
    rival: {
      present: rival.present === true,
      lane: typeof rival.lane === 'number' ? rival.lane : null,
      score: Number(rival.score ?? 0),
      finalScore: Number(rival.finalScore ?? 0),
      status: String(rival.status ?? 'absent'),
    },
    prize: {
      unlocked: prize.unlocked ?? null,
      next: prize.next ?? null,
    },
    apiKey: typeof json.apiKey === 'string' ? json.apiKey : undefined,
    replay: Array.isArray(json.replay) ? (json.replay as string[]) : undefined,
  };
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

function CartSprite({
  lane,
  running,
  reduced,
  ghost,
}: {
  lane: number;
  running: boolean;
  reduced: boolean;
  ghost?: boolean;
}) {
  if (ghost) {
    return (
      <div className="chg-game-ghost" style={{ ['--lane' as string]: lane }}>
        <img
          src={GAME_ASSETS.ghost}
          alt=""
          className={GAME_ASSETS.ghostNeedsTint ? 'is-tint' : undefined}
        />
      </div>
    );
  }
  const cart = running && !reduced ? GAME_ASSETS.mascotRunning : GAME_ASSETS.mascotIdle;
  if (GAME_ASSETS.playerComposed) {
    return (
      <div className="chg-game-player is-composed" style={{ ['--lane' as string]: lane }}>
        <img className="cart" src={GAME_ASSETS.player} alt="" />
      </div>
    );
  }
  return (
    <div className="chg-game-player" style={{ ['--lane' as string]: lane }}>
      <img className="monkey" src={GAME_ASSETS.player} alt="" />
      <img className="cart" src={cart} alt="" />
    </div>
  );
}

function Board({
  view,
  reduced,
  interactive,
  onLeft,
  onRight,
  onHoldLeft,
  onHoldRight,
  onRelease,
  onTouchStart,
  onTouchEnd,
}: {
  view: GameView;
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
  const rows = view.ahead.slice().reverse();
  const seconds = Math.max(0, Math.ceil(view.secondsLeft));
  return (
    <>
      <h2 className="chg-game-vs">{gameCopy.scoreLabel}</h2>
      <div className="chg-game-score">
        <div className="chg-game-pill">
          <span>{gameCopy.you}</span>
          <strong data-testid="game-score">{gameCopy.points(view.score)}</strong>
        </div>
        <div className="chg-game-pill">
          <span>{gameCopy.rival}</span>
          <strong data-testid="game-rival">
            {view.rival.present ? gameCopy.points(view.status === 'playing' ? view.rival.score : view.rival.finalScore) : '0'}
          </strong>
        </div>
        <div className="chg-game-time">
          <span>{gameCopy.time}</span>
          <strong data-testid="game-time">{gameCopy.seconds(seconds)}</strong>
        </div>
      </div>
      <div
        className="chg-game-aisle"
        role="group"
        aria-label={gameCopy.aisle}
        data-testid="game-aisle"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {rows.map((row) => (
          <div className="chg-game-row" key={row.distance}>
            {row.lanes.map((cell) => (
              <div className="chg-game-cell" key={cell.lane}>
                {cell.kind === 'obstacle' ? <div className="chg-game-shelf">{gameCopy.shelf}</div> : null}
                {cell.kind === 'product' ? <div className="chg-game-product">{cell.name}</div> : null}
              </div>
            ))}
          </div>
        ))}
        <div className="chg-game-stage">
          {view.rival.present && view.rival.lane !== null && view.rival.status !== 'absent' ? (
            <CartSprite lane={view.rival.lane} running={false} reduced={reduced} ghost />
          ) : null}
          {view.status !== 'finished' ? (
            <CartSprite lane={view.lane} running={view.status === 'playing'} reduced={reduced} />
          ) : (
            <div className="chg-game-win">
              <img src={GAME_ASSETS.win} alt="" data-testid="game-win-art" />
            </div>
          )}
        </div>
      </div>
      {interactive ? (
        <div className="chg-game-actions">
          <button
            type="button"
            data-testid="game-left"
            aria-keyshortcuts="ArrowLeft"
            onClick={onLeft}
            onPointerDown={onHoldLeft}
            onPointerUp={onRelease}
            onPointerCancel={onRelease}
          >
            {gameCopy.left}
          </button>
          <button
            type="button"
            data-testid="game-right"
            aria-keyshortcuts="ArrowRight"
            onClick={onRight}
            onPointerDown={onHoldRight}
            onPointerUp={onRelease}
            onPointerCancel={onRelease}
          >
            {gameCopy.right}
          </button>
        </div>
      ) : null}
    </>
  );
}

function viewFrom(run: Run, tape: GhostTape | null, meta: { gameId: string; seed: string }): GameView {
  return asView(toStateJson(run, tape, meta));
}

export function PlayRunner({ seed, embed }: { seed?: string; embed?: boolean }) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<'intro' | 'loading' | 'playing' | 'over' | 'error'>('intro');
  const [view, setView] = useState<GameView | null>(null);
  const [verified, setVerified] = useState(false);
  const [live, setLive] = useState('');
  const held = useRef<Direction>('stay');
  const queued = useRef<Direction | null>(null);
  const touchX = useRef<number | null>(null);
  const runRef = useRef<Run | null>(null);
  const tapeRef = useRef<GhostTape | null>(null);
  const metaRef = useRef({ gameId: '', seed: '', apiKey: '' });
  const playRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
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
  }, [seed]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const down = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        held.current = 'left';
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        held.current = 'right';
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
      const shown = viewFrom(next, tapeRef.current, metaRef.current);
      setView(shown);
      if (next.lastPickup) setLive(gameCopy.pickup(next.lastPickup.name, next.score));
      if (next.status === 'playing') {
        timer = window.setTimeout(tick, STEP_MS);
        return;
      }
      setPhase('over');
      setLive(next.status === 'crashed' ? gameCopy.crash : gameCopy.finished(next.score));
      void finish(next);
    };
    timer = window.setTimeout(tick, STEP_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [phase]);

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
      const local = viewFrom(run, tapeRef.current, meta);
      setView(local);
      report(local, false);
    }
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
      prize: ok ? shown.prize.unlocked : null,
    });
  }

  async function begin() {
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
        setPhase('error');
        return;
      }
      const opened = asView(json);
      const moves = (opened.replay ?? []).filter(isDirection);
      const tape: GhostTape | null = moves.length
        ? { seed: opened.seed, score: opened.rival.finalScore, moves, gameId: 'replay' }
        : null;
      metaRef.current = { gameId: opened.gameId, seed: opened.seed, apiKey: opened.apiKey ?? '' };
      tapeRef.current = tape;
      const run = createRun(opened.seed);
      runRef.current = run;
      held.current = 'stay';
      setView(viewFrom(run, tape, metaRef.current));
      setPhase('playing');
    } catch {
      setPhase('error');
    }
  }

  const prizeLine = !view
    ? null
    : view.prize.unlocked
      ? gameCopy.unlocked(view.prize.unlocked.name)
      : view.prize.next
        ? gameCopy.need(view.prize.next.pointsToGo, view.prize.next.name)
        : null;

  return (
    <div className="chg-game-shell">
      <h1>{gameCopy.title}</h1>
      <p className="sr-only" aria-live="polite" data-testid="game-live">
        {live}
      </p>
      {phase === 'intro' ? (
        <>
          <div className="chg-game-aisle" aria-hidden="true">
            <div className="chg-game-stage">
              <CartSprite lane={1} running={false} reduced={reduced} />
            </div>
          </div>
          <p className="chg-game-lead">{gameCopy.lead}</p>
          <p className="chg-game-help">{gameCopy.instructions}</p>
          <button type="button" className="chg-game-play" data-testid="game-play" ref={playRef} onClick={() => void begin()}>
            {gameCopy.play}
          </button>
        </>
      ) : null}
      {phase === 'loading' ? (
        <p className="chg-game-note" role="status">
          {gameCopy.loading}
        </p>
      ) : null}
      {phase === 'error' ? (
        <p className="chg-game-alert" role="alert">
          {gameCopy.openFail}
        </p>
      ) : null}
      {view && phase !== 'intro' && phase !== 'error' ? (
        <Board
          view={view}
          reduced={reduced}
          interactive={phase === 'playing'}
          onLeft={() => {
            queued.current = 'left';
          }}
          onRight={() => {
            queued.current = 'right';
          }}
          onHoldLeft={() => {
            held.current = 'left';
          }}
          onHoldRight={() => {
            held.current = 'right';
          }}
          onRelease={() => {
            held.current = 'stay';
          }}
          onTouchStart={(event) => {
            touchX.current = event.changedTouches[0]?.clientX ?? null;
          }}
          onTouchEnd={(event) => {
            const start = touchX.current;
            const end = event.changedTouches[0]?.clientX;
            touchX.current = null;
            if (start == null || end == null) return;
            const delta = end - start;
            if (delta > 36) queued.current = 'right';
            if (delta < -36) queued.current = 'left';
          }}
        />
      ) : null}
      {prizeLine && view && phase !== 'intro' ? <p className="chg-game-note">{prizeLine}</p> : null}
      {phase === 'over' && view ? (
        <div className="chg-game-end">
          <p className="chg-game-note" data-testid="game-end">
            {view.status === 'crashed' ? gameCopy.crash : gameCopy.finished(view.score)}
          </p>
          {view.rival.present ? <p className="chg-game-note">{view.beatRival ? gameCopy.beat : gameCopy.behind}</p> : <p className="chg-game-note">{gameCopy.noRival}</p>}
          {!verified ? (
            <p className="chg-game-alert" role="alert">
              {gameCopy.saveFail}
            </p>
          ) : null}
          {!embed && verified && view.prize.unlocked ? (
            <p className="chg-game-note">{gameCopy.askSentence(view.prize.unlocked.name)}</p>
          ) : null}
          <button type="button" data-testid="game-again" onClick={() => { setPhase('intro'); setView(null); playRef.current?.focus(); }}>
            {gameCopy.again}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function WatchRunner({ gameId }: { gameId: string }) {
  const reduced = useReducedMotion();
  const [view, setView] = useState<GameView | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (stopped) return;
      try {
        const res = await fetch(`/api/game/state?gameId=${encodeURIComponent(gameId)}`, {
          cache: 'no-store',
          headers: { accept: 'application/json' },
        });
        if (stopped) return;
        if (res.status === 404) {
          setMissing(true);
        } else if (res.ok) {
          setMissing(false);
          setView(asView((await res.json()) as Record<string, unknown>));
        }
      } catch {
        // A missed poll is the next poll. The run stays where it was.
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
    <div className="chg-game-shell">
      <h1>{gameCopy.title}</h1>
      <p className="chg-game-note">{gameCopy.watching}</p>
      {missing ? (
        <p className="chg-game-alert" role="alert">
          {gameCopy.watchMissing}
        </p>
      ) : null}
      {view ? (
        <Board
          view={view}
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
  );
}
