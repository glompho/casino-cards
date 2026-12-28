import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { cardLabel, sortCards } from '../game/cards';
import { buildBotView, chooseBotPlay } from '../game/bot';
import { describePlayOption } from '../game/labels';
import { DEFAULT_PLAY_LIMITS, generateLegalPlaysLimited, playKey } from '../game/legal';
import { BOT, HUMAN, TARGET_SCORE } from '../game/types';
import type { Play, PlayerId } from '../game/types';
import { CardBack, PlayingCard } from './CardView';
import { ControlsDialog } from './ControlsDialog';
import { HandRow } from './HandRow';
import { MetaLine } from './MetaLine';
import { NewGameDialog } from './NewGameDialog';
import { OptionButton } from './OptionButton';
import { RulesDialog } from './RulesDialog';
import { SummaryDialog } from './SummaryDialog';
import { BuildView, LooseCard } from './TablePieces';
import type { GameClient, GameState } from './useGame';

/** `?fast=1` shortens the bot's pause (handy for automated playtests). */
const FAST_MODE =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fast');

/** Bot pacing: forced moves resolve quickly; open positions think for a human-feeling beat. */
const BOT_FORCED_DELAY_MS = 220;
const BOT_MIN_DELAY_MS = 600;
const BOT_MAX_DELAY_MS = 950;

function botDelayMs(forced: boolean): number {
  if (FAST_MODE) return 40;
  if (forced) return BOT_FORCED_DELAY_MS;
  return BOT_MIN_DELAY_MS + Math.round(Math.random() * (BOT_MAX_DELAY_MS - BOT_MIN_DELAY_MS));
}

/** Touch and pen taps preview an action first; mouse clicks and keys commit at once. */
function isTouchPointer(pointerType: string): boolean {
  return pointerType === 'touch' || pointerType === 'pen';
}

interface BoardProps {
  state: GameState;
  client: GameClient;
  restored: boolean;
  onNewGame: () => void;
}

interface Preview {
  loose: Set<string>;
  builds: Set<string>;
}

/** Table cards touched by a play, for hover previews. */
function previewFor(play: Play | undefined): Preview {
  const loose = new Set<string>();
  const builds = new Set<string>();
  if (!play) return { loose, builds };
  const a = play.action;
  if (a.type === 'capture') {
    a.loose.forEach((id) => {
      loose.add(id);
    });
    a.builds.forEach((id) => {
      builds.add(id);
    });
  } else if (a.type === 'build') {
    a.loose.forEach((id) => {
      loose.add(id);
    });
  } else if (a.type === 'add') {
    a.loose.forEach((id) => {
      loose.add(id);
    });
    builds.add(a.buildId);
    if (a.foldedBuildId) builds.add(a.foldedBuildId);
  }
  return { loose, builds };
}

/** Union of every table target touched by a set of plays (used while dragging). */
function targetsForPlays(plays: readonly Play[]): Preview {
  const loose = new Set<string>();
  const builds = new Set<string>();
  for (const play of plays) {
    const targets = previewFor(play);
    targets.loose.forEach((id) => {
      loose.add(id);
    });
    targets.builds.forEach((id) => {
      builds.add(id);
    });
  }
  return { loose, builds };
}

type DropZone = 'none' | 'loose' | 'build' | 'table';

interface CardDrag {
  cardId: string;
  x: number;
  y: number;
  zone: DropZone;
  targetId?: string;
  play?: Play;
}

/** True when a table card id is a target of the given non-trail play. */
function playTouchesTarget(play: Play, looseId?: string, buildId?: string): boolean {
  const a = play.action;
  if (a.type === 'capture') {
    return (
      (looseId !== undefined && a.loose.includes(looseId)) ||
      (buildId !== undefined && a.builds.includes(buildId))
    );
  }
  if (a.type === 'build') return looseId !== undefined && a.loose.includes(looseId);
  if (a.type === 'add') {
    return (
      (looseId !== undefined && a.loose.includes(looseId)) ||
      (buildId !== undefined && (a.buildId === buildId || a.foldedBuildId === buildId))
    );
  }
  return false;
}

/**
 * Work out what dropping a dragged hand card at a screen point means.
 * A table card resolves to the first legal play of the card touching it;
 * empty table space resolves to Trail when legal (otherwise the caller opens
 * the option list); anything else cancels.
 */
function resolveDrop(x: number, y: number, cardPlays: readonly Play[]) {
  const element = document.elementFromPoint(x, y);
  const target = element?.closest<HTMLElement>('[data-loose-id], [data-build-id]');
  if (target) {
    const looseId = target.dataset.looseId;
    const buildId = target.dataset.buildId;
    const play = cardPlays.find(
      (p) => p.action.type !== 'trail' && playTouchesTarget(p, looseId, buildId),
    );
    return {
      zone: (looseId !== undefined ? 'loose' : 'build') as DropZone,
      targetId: looseId ?? buildId,
      ...(play ? { play } : {}),
    };
  }
  if (element?.closest('[data-drop-table]')) {
    const play = cardPlays.find((p) => p.action.type === 'trail');
    return { zone: 'table' as DropZone, ...(play ? { play } : {}) };
  }
  return { zone: 'none' as DropZone };
}

/* ------------------------------------------------------------------ */
/* Board                                                                */
/* ------------------------------------------------------------------ */

export function Board({ state, client, restored, onNewGame }: BoardProps) {
  const { G, ctx } = state;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [armedKey, setArmedKey] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmNewGame, setConfirmNewGame] = useState(false);
  const [showRestored, setShowRestored] = useState(restored);
  const [usingKeyboard, setUsingKeyboard] = useState(false);
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const suppressClickRef = useRef(false);

  const gameOver = Boolean(ctx.gameover);
  const phase = ctx.phase;
  const currentPlayer = ctx.currentPlayer as PlayerId;
  const inPlay = phase === 'play' && !gameOver;

  const yourTurn = inPlay && currentPlayer === HUMAN && !G.handComplete;
  const botTurn = inPlay && currentPlayer === BOT && !G.handComplete;
  const summary = G.lastHand && (phase === 'handOver' || gameOver) ? G.lastHand : null;

  /* --------------------------- input modality -------------------- */
  // Show keyboard hints (1–4 badges, Enter/Esc keycaps) only after the player
  // actually uses the keyboard; any mouse or touch pointer hides them again.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      setUsingKeyboard(true);
    };
    const onPointerDown = () => setUsingKeyboard(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);

  // "?" opens or closes the compact controls cheat sheet.
  useEffect(() => {
    if (rulesOpen || summary || confirmNewGame) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // "?" is Shift+/ on a US layout; accept both forms for other layouts and
      // for synthetic key events that report the unshifted key.
      const isHelpKey = e.key === '?' || (e.key === '/' && e.shiftKey);
      if (!isHelpKey || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      setHelpOpen((open) => !open);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rulesOpen, summary, confirmNewGame]);

  /* --------------------------- restored toast --------------------- */
  useEffect(() => {
    if (!restored) {
      setShowRestored(false);
      return;
    }
    setShowRestored(true);
    const timer = window.setTimeout(() => setShowRestored(false), 2800);
    return () => window.clearTimeout(timer);
  }, [restored]);

  /* ----------------------------- bot ----------------------------- */
  useEffect(() => {
    if (!botTurn) return;
    const view = buildBotView(G, BOT);
    const { plays: botChoices } = generateLegalPlaysLimited(BOT, view.hand, view.table);
    const forced = botChoices.length === 1;
    const timer = window.setTimeout(() => {
      try {
        const play = forced ? botChoices[0] : chooseBotPlay(view);
        client.moves.play(play);
      } catch (err) {
        console.error('Bot failed to play', err);
      }
    }, botDelayMs(forced));
    return () => window.clearTimeout(timer);
  }, [botTurn, G, client]);

  /* ----------------------- selection handling -------------------- */
  const hand = useMemo(() => sortCards(G.hands[HUMAN]), [G.hands]);

  const legalResult = useMemo(
    () => (yourTurn ? generateLegalPlaysLimited(HUMAN, hand, G.table) : { plays: [], truncated: false }),
    [yourTurn, hand, G.table],
  );
  const legalPlays = legalResult.plays;

  // Hand cards that can do something other than just trail sit in a mustard frame.
  const actionableCardIds = useMemo(() => {
    const ids = new Set<string>();
    for (const play of legalPlays) {
      if (play.action.type !== 'trail') ids.add(play.cardId);
    }
    return ids;
  }, [legalPlays]);

  // Any new game state invalidates the current selection. Reading `state._stateID`
  // is deliberate: the effect must re-run whenever a move advances the game.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset selection whenever the game state advances
  useEffect(() => {
    setSelectedId(null);
    setHoveredKey(null);
    setArmedKey(null);
  }, [state._stateID]);

  const selectedCard = selectedId ? hand.find((c) => c.id === selectedId) : undefined;
  const options = useMemo(
    () => (selectedId ? legalPlays.filter((p) => p.cardId === selectedId) : []),
    [legalPlays, selectedId],
  );
  // Trail stays pinned beside the scrolling strip on desktop; on phones the
  // options stack into a full-width action sheet.
  const trailOptions = options.filter((o) => o.action.type === 'trail');
  const playOptions = options.filter((o) => o.action.type !== 'trail');

  // What Enter plays and what the table preview shows: the hovered/focused/tapped
  // option, falling back to the first real action (or Trail if that is all there is).
  const highlightedOption =
    (hoveredKey ? options.find((p) => playKey(p) === hoveredKey) : undefined) ??
    playOptions[0] ??
    trailOptions[0];
  const highlightedKey = highlightedOption ? playKey(highlightedOption) : null;
  const armedOption = armedKey ? options.find((p) => playKey(p) === armedKey) : undefined;

  // While dragging a hand card, preview every table card any legal action of
  // that card touches; otherwise preview the highlighted option.
  const dragPlays = drag ? legalPlays.filter((p) => p.cardId === drag.cardId) : [];
  const dragTargets = drag ? targetsForPlays(dragPlays) : null;
  const preview = dragTargets ?? previewFor(highlightedOption);
  const dragCard = drag ? hand.find((c) => c.id === drag.cardId) : undefined;
  let dragLabel: string | null = null;
  if (drag) {
    if (drag.play) {
      dragLabel = `Drop to ${describePlayOption(drag.play, hand, G.table).verb}`;
    } else if (drag.zone === 'table') {
      dragLabel = 'Release to choose an action';
    } else if (drag.zone !== 'none') {
      dragLabel = 'No play on that card';
    } else {
      dragLabel = 'Drag onto the table';
    }
  }

  const toggleCard = useCallback((id: string) => {
    setHoveredKey(null);
    setArmedKey(null);
    setSelectedId((cur) => (cur === id ? null : id));
  }, []);

  const handleCardToggle = (id: string) => {
    if (suppressClickRef.current) return;
    toggleCard(id);
  };

  const playCard = useCallback(
    (play: Play) => {
      setSelectedId(null);
      setHoveredKey(null);
      setArmedKey(null);
      setDrag(null);
      client.moves.play(play);
    },
    [client],
  );

  const activateOption = (opt: Play, pointerType: string) => {
    const key = playKey(opt);
    // On touch, the first tap only arms the action so a mis-tap can be fixed.
    if (isTouchPointer(pointerType) && armedKey !== key) {
      setArmedKey(key);
      setHoveredKey(key);
      return;
    }
    playCard(opt);
  };

  /**
   * Desktop drag-and-drop: dragging a non-touch hand card highlights every
   * legal table target; dropping resolves to an action as described in
   * resolveDrop. A plain click still selects/deselects the card.
   */
  const onCardPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, cardId: string) => {
    if (!yourTurn || event.button !== 0 || event.pointerType === 'touch') return;
    const cardPlays = legalPlays.filter((p) => p.cardId === cardId);
    if (cardPlays.length === 0) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const controller = new AbortController();
    let active = false;

    const finish = (up: PointerEvent, cancelled: boolean) => {
      if (up.pointerId !== pointerId) return;
      controller.abort();
      setDrag(null);
      if (!active) return;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      if (cancelled) return;
      const drop = resolveDrop(up.clientX, up.clientY, cardPlays);
      if (drop.play) {
        playCard(drop.play);
      } else if (drop.zone === 'table') {
        // Empty table with no legal trail: open the option list instead.
        setHoveredKey(null);
        setArmedKey(null);
        setSelectedId(cardId);
      }
    };

    window.addEventListener(
      'pointermove',
      (move) => {
        if (move.pointerId !== pointerId) return;
        if (!active) {
          if (Math.hypot(move.clientX - startX, move.clientY - startY) < 6) return;
          active = true;
          suppressClickRef.current = true;
        }
        move.preventDefault();
        const drop = resolveDrop(move.clientX, move.clientY, cardPlays);
        setDrag({ cardId, x: move.clientX, y: move.clientY, ...drop });
      },
      { signal: controller.signal },
    );
    window.addEventListener('pointerup', (up) => finish(up, false), { signal: controller.signal });
    window.addEventListener('pointercancel', (up) => finish(up, true), { signal: controller.signal });
  };

  // Keyboard shortcuts: 1–4 pick a hand card, Enter plays the highlighted
  // option, Esc cancels the selection. Dialogs own the keyboard while open.
  useEffect(() => {
    if (rulesOpen || summary || helpOpen || confirmNewGame) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;

      if (e.key === 'Escape') {
        if (!selectedId) return;
        e.preventDefault();
        setSelectedId(null);
        setHoveredKey(null);
        setArmedKey(null);
        return;
      }
      if (!yourTurn) return;

      if (e.key >= '1' && e.key <= '4' && e.key.length === 1) {
        const card = hand[Number(e.key) - 1];
        if (!card) return;
        e.preventDefault();
        setHoveredKey(null);
        setArmedKey(null);
        setSelectedId((cur) => (cur === card.id ? null : card.id));
        return;
      }

      if (e.key !== 'Enter' || !selectedId || !highlightedOption) return;
      // Focused action buttons, dialogs and links handle Enter themselves; a
      // focused hand card still counts as "Enter plays the highlighted option".
      if (target?.closest('button:not([data-hand-card]), a')) return;
      e.preventDefault();
      playCard(highlightedOption);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rulesOpen, summary, helpOpen, confirmNewGame, yourTurn, hand, selectedId, highlightedOption, playCard]);

  const handleNewGame = useCallback(() => {
    setSelectedId(null);
    setHoveredKey(null);
    setArmedKey(null);
    setDrag(null);
    setRulesOpen(false);
    setHelpOpen(false);
    setConfirmNewGame(false);
    onNewGame();
  }, [onNewGame]);

  const matchInProgress = !gameOver && (state._stateID > 0 || phase === 'handOver');
  const requestNewGame = () => {
    if (matchInProgress) setConfirmNewGame(true);
    else handleNewGame();
  };
  const handleKeepPlaying = () => setConfirmNewGame(false);
  const handleConfirmNewGame = () => {
    setConfirmNewGame(false);
    handleNewGame();
  };

  const handleNextHand = () => {
    setSelectedId(null);
    setHoveredKey(null);
    setArmedKey(null);
    setDrag(null);
    client.moves.nextHand();
  };

  /* ----------------------------- derived ------------------------- */
  const humanOwnsBuild = G.table.builds.some((b) => b.lastAddedBy === HUMAN);

  let hint: string;
  if (gameOver) hint = 'Match complete.';
  else if (phase === 'handOver') hint = 'Hand complete.';
  else if (botTurn) hint = 'Bot is thinking…';
  else if (yourTurn) hint = 'Your turn — choose a card from your hand.';
  else hint = 'Waiting…';

  const lastAction = G.lastAction;
  const notice = G.notice;
  const showNotice =
    Boolean(notice) &&
    notice !== lastAction?.text &&
    !notice?.startsWith('Hand ') &&
    notice !== 'Match complete';
  const tableEmpty = G.table.loose.length === 0 && G.table.builds.length === 0;
  const deckEmpty = G.deck.length === 0;

  const renderOption = (opt: Play) => {
    const key = playKey(opt);
    return (
      <OptionButton
        key={key}
        text={describePlayOption(opt, hand, G.table)}
        hot={highlightedKey === key}
        armed={armedKey === key}
        keyHint={usingKeyboard && highlightedKey === key ? 'Enter' : null}
        onActivate={(pointerType) => activateOption(opt, pointerType)}
        onHoverStart={() => setHoveredKey(key)}
        onHoverEnd={() => setHoveredKey((k) => (k === key ? null : k))}
      />
    );
  };

  return (
    <div
      className={`flex h-dvh flex-col overflow-hidden bg-paper text-ink sm:h-auto sm:min-h-dvh sm:overflow-visible ${
        drag ? 'select-none' : ''
      }`}
    >
      {/* ------------------------------ header ------------------------------ */}
      <header className="on-ink shrink-0 border-b-4 border-ink bg-ink text-cream">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5 sm:gap-x-3 sm:px-6">
          <div className="shrink-0">
            <h1 className="font-hand text-2xl font-bold leading-none tracking-wide text-mustard sm:text-[1.55rem]">
              CASINO
            </h1>
            <svg viewBox="0 0 160 10" className="mt-0.5 h-1.5 w-full" aria-hidden="true" preserveAspectRatio="none">
              <path
                d="M2 6 C 26 1, 48 9, 72 5 S 122 8, 158 3"
                fill="none"
                stroke="var(--color-mustard)"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span className="hidden font-hand text-xs tracking-wider text-sky xl:inline">
            capture · build · sweep
          </span>

          <div className="order-3 mx-auto flex w-full items-center justify-center gap-2 border-[3px] border-ink bg-cream px-3 py-1 text-ink sm:order-none sm:w-auto sm:gap-2.5 sm:px-4">
            <span className="font-hand text-sm font-bold text-vermilion">You</span>
            <span className="font-hand text-2xl font-bold leading-none tabular-nums text-vermilion">
              {G.matchScore['0']}
            </span>
            <span className="font-hand text-[11px] leading-none text-muted">to {TARGET_SCORE}</span>
            <span className="font-hand text-2xl font-bold leading-none tabular-nums text-teal">
              {G.matchScore['1']}
            </span>
            <span className="font-hand text-sm font-bold text-teal">Bot</span>
          </div>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Controls and shortcuts"
              aria-keyshortcuts="?"
              title="Controls & shortcuts (?)"
              className="border-[3px] border-ink bg-cream px-1.5 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard sm:px-2.5"
            >
              ?
            </button>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="border-[3px] border-ink bg-cream px-1.5 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard sm:px-3"
            >
              Rules
            </button>
            <button
              type="button"
              onClick={requestNewGame}
              className="border-[3px] border-ink bg-cream px-1.5 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard sm:px-3"
            >
              New game
            </button>
          </div>
        </div>
      </header>

      {/* ------------------------------- main ------------------------------- */}
      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-2.5 px-2.5 pt-2.5 pb-0 sm:gap-3 sm:px-6 sm:py-3">
        {/* Scrollable table area on phones; normal page flow from sm up. */}
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto sm:gap-3 sm:overflow-visible">
          {/* Opponent strip */}
          <section className="inked flex flex-wrap items-center gap-x-3 gap-y-2 bg-cream px-3 py-1.5 sm:px-4">
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center border-[3px] border-ink bg-teal font-hand text-base font-bold leading-none text-cream">
                B
              </div>
              <div>
                <div className="font-hand text-base font-bold leading-5 text-ink">Bot</div>
                <MetaLine
                  pile={G.captured[BOT].length}
                  sweeps={G.sweeps[BOT]}
                  dealer={G.dealer === BOT}
                  status={
                    botTurn ? (
                      <span className="inline-flex items-center gap-1 font-hand font-bold text-teal">
                        thinking
                        <span className="thinking-cards" aria-hidden="true">
                          <span className="thinking-card" />
                          <span className="thinking-card" />
                          <span className="thinking-card" />
                        </span>
                      </span>
                    ) : (
                      <span>waiting</span>
                    )
                  }
                />
              </div>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <span className="font-hand text-xs font-bold text-muted">Hand</span>
              <div className="flex items-center">
                {G.hands[BOT].map((card, i) => (
                  <CardBack key={card.id} className={`w-6 sm:w-7 ${i === 0 ? '' : '-ml-2'}`} />
                ))}
                {G.hands[BOT].length === 0 && <span className="text-xs text-muted">empty</span>}
              </div>
            </div>
          </section>

          {/* Table */}
          <section
            data-drop-table=""
            className="relative flex min-h-[150px] flex-1 flex-col items-center justify-center gap-3 border-4 border-ink bg-tableblue px-3 py-6 sm:gap-4 sm:px-6 sm:py-6"
          >
            <div className="pointer-events-none absolute left-4 top-2.5 font-hand text-xs font-bold leading-none text-sky sm:text-sm">
              Hand {G.handNumber}
            </div>
            <div className="pointer-events-none absolute right-4 top-2.5 flex items-center gap-2 font-hand text-xs font-bold leading-none text-sky sm:text-sm">
              {deckEmpty && inPlay && (
                <span className="rotate-1 border-2 border-ink bg-mustard px-2 py-0.5 text-[11px] font-bold text-ink">
                  Last deal
                </span>
              )}
              <span>Stock {G.deck.length}</span>
            </div>

            {tableEmpty ? (
              <div className="flex max-w-sm flex-col items-center gap-1.5 text-center">
                <p className="font-hand text-2xl font-bold leading-tight text-cream">The table is clear</p>
                <p className="text-xs leading-relaxed text-sky">
                  {lastAction?.swept
                    ? 'That capture was a sweep. The next player trails a card to start again.'
                    : 'Nothing to capture or build on — trail a card to start the table again.'}
                </p>
              </div>
            ) : (
              <>
                {G.table.loose.length > 0 && (
                  <div className="flex max-w-full flex-wrap items-center justify-center gap-x-1 gap-y-2 sm:gap-x-2">
                    {G.table.loose.map((c) => (
                      <LooseCard
                        key={c.id}
                        card={c}
                        highlighted={preview.loose.has(c.id)}
                        dropHovered={Boolean(drag?.play && drag.zone === 'loose' && drag.targetId === c.id)}
                      />
                    ))}
                  </div>
                )}

                {G.table.builds.length > 0 && (
                  <div className="flex max-w-full flex-wrap items-start justify-center gap-x-2 gap-y-4 sm:gap-x-4">
                    {G.table.builds.map((b) => (
                      <BuildView
                        key={b.id}
                        build={b}
                        highlighted={preview.builds.has(b.id)}
                        isYours={b.lastAddedBy === HUMAN}
                        dropHovered={Boolean(drag?.play && drag.zone === 'build' && drag.targetId === b.id)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Last action / notice */}
          <div className="flex min-h-[2.1rem] flex-wrap items-center justify-center gap-x-2 gap-y-1 px-1 text-center">
            {lastAction ? (
              <p className="-rotate-[0.4deg] border-[3px] border-ink bg-cream px-3 py-0.5 font-hand text-sm font-bold leading-snug text-ink">
                <span
                  className={`mr-1.5 inline-block h-2.5 w-2.5 border-2 border-ink align-baseline ${
                    lastAction.player === HUMAN ? 'bg-vermilion' : 'bg-teal'
                  }`}
                />
                {lastAction.text}
              </p>
            ) : notice ? (
              <p className="font-hand text-sm font-bold text-muted">{notice}</p>
            ) : null}
            {lastAction && showNotice && notice && (
              <span className="rotate-[0.6deg] border-2 border-ink bg-mustard px-2.5 py-0.5 font-hand text-xs font-bold leading-5 text-ink">
                {notice}
              </span>
            )}
          </div>

        </div>

        {/* Player dock — pinned to the bottom of the viewport on phones. */}
        <section className="inked shrink-0 bg-cream px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:py-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center border-[3px] border-ink bg-vermilion font-hand text-base font-bold leading-none text-cream">
                Y
              </div>
              <div>
                <div className="font-hand text-base font-bold leading-5 text-ink">You</div>
                <MetaLine
                  pile={G.captured[HUMAN].length}
                  sweeps={G.sweeps[HUMAN]}
                  dealer={G.dealer === HUMAN}
                  status={
                    yourTurn ? <span className="font-hand font-bold text-vermilion">your move</span> : undefined
                  }
                />
              </div>
            </div>

            {/* Card marker legend (hidden on narrow screens to save room). */}
            <div className="ml-auto hidden items-center gap-2 font-hand text-[11px] font-bold leading-none text-muted md:flex">
              <span className="border-2 border-ink bg-vermilion px-1.5 py-0.5 text-cream">+1 / +2</span>
              <span>scoring card</span>
              <span className="border-2 border-ink bg-mustard px-1.5 py-0.5 text-ink">♠</span>
              <span>spade — most spades = 1 pt</span>
            </div>
          </div>

          {/* Action chooser / hint — fixed height on desktop; a stacked action sheet on phones. */}
          <div className="mt-1.5 min-h-[122px] sm:h-[122px] sm:min-h-0">
            {yourTurn && selectedCard ? (
              <div className="flex min-h-[122px] flex-col border-[3px] border-ink bg-paper p-2 sm:h-full sm:min-h-0 sm:p-2.5">
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <p className="min-w-0 truncate font-hand text-base font-bold leading-tight text-ink">
                    Play{' '}
                    <span className="underline decoration-vermilion decoration-[3px] underline-offset-4">
                      {cardLabel(selectedCard)}
                    </span>{' '}
                    as…
                  </p>
                  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                    {legalResult.truncated && (
                      <span
                        className="hidden text-[11px] leading-tight text-muted sm:inline"
                        title={`Crowded table: showing the strongest up to ${DEFAULT_PLAY_LIMITS.captures} captures, ${DEFAULT_PLAY_LIMITS.builds} builds and ${DEFAULT_PLAY_LIMITS.adds} adds per card.`}
                      >
                        Crowded table — top options shown
                      </span>
                    )}
                    {usingKeyboard && highlightedOption && (
                      <span className="hidden text-[11px] leading-tight text-muted lg:inline">
                        Enter plays highlighted
                      </span>
                    )}
                    {armedOption && (
                      <button
                        type="button"
                        onClick={() => playCard(armedOption)}
                        aria-label={`Play ${describePlayOption(armedOption, hand, G.table).verb}`}
                        className="border-2 border-ink bg-vermilion px-2.5 py-0.5 font-hand text-xs font-bold leading-5 text-cream hover:bg-mustard hover:text-ink"
                      >
                        Play
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleCard(selectedCard.id)}
                      className="border-2 border-ink bg-cream px-2.5 py-0.5 font-hand text-xs font-bold leading-5 text-ink hover:bg-mustard"
                    >
                      Cancel
                      {usingKeyboard && (
                        <span className="keycap ml-1.5 align-middle" aria-hidden="true">
                          Esc
                        </span>
                      )}
                    </button>
                  </div>
                </div>
                <div className="option-sheet mt-2 flex max-h-[34dvh] min-h-0 flex-col gap-2 overflow-y-auto pr-0.5 sm:max-h-none sm:flex-1 sm:flex-row sm:items-start sm:gap-2 sm:overflow-visible sm:pr-0">
                  {options.length === 0 && (
                    <p className="text-sm text-muted">No legal plays with this card.</p>
                  )}
                  {/* Phones: stacked full-width buttons, real actions first and Trail last.
                      Desktop: Trail is the fixed left anchor and actions stack from the right. */}
                  {playOptions.length > 0 && (
                    <div className="order-1 flex min-w-0 flex-1 justify-end sm:order-2">
                      <div className="option-strip flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:max-w-full sm:flex-row sm:overflow-x-auto sm:pb-1.5 sm:pl-1">
                        {playOptions.map(renderOption)}
                      </div>
                    </div>
                  )}
                  {trailOptions.length > 0 && (
                    <div className="order-2 shrink-0 sm:order-1 sm:pb-1.5">{trailOptions.map(renderOption)}</div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[122px] flex-col items-center justify-center border-2 border-dashed border-muted px-4 text-center sm:h-full sm:min-h-0">
                <p
                  className={`font-hand text-base font-bold leading-tight sm:text-lg ${
                    yourTurn ? 'text-ink' : botTurn ? 'text-teal' : 'text-muted'
                  }`}
                >
                  {hint}
                </p>
                {yourTurn && usingKeyboard && (
                  <p className="mt-1 hidden text-xs text-muted sm:block">
                    1–4 pick a card · Enter plays highlighted · Esc cancels · ? controls
                  </p>
                )}
                {yourTurn && humanOwnsBuild && (
                  <p className="mt-1 text-xs text-muted">
                    You were the last to add to a build, so you can't trail this turn.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Hand: mustard frame = has a non-trail play; vermilion frame = selected */}
          <HandRow
            hand={hand}
            yourTurn={yourTurn}
            selectedId={selectedId}
            actionableCardIds={actionableCardIds}
            showKeyHints={usingKeyboard}
            onToggle={handleCardToggle}
            onCardPointerDown={onCardPointerDown}
          />
        </section>
      </main>

      {/* Drag ghost follows the pointer while dragging a hand card onto the table. */}
      {drag && dragCard && (
        <div
          className="pointer-events-none fixed z-[70] flex flex-col items-center gap-1.5"
          style={{ left: drag.x, top: drag.y, transform: 'translate(-50%, 10px)' }}
        >
          <div className="-rotate-3">
            <PlayingCard card={dragCard} showMarkers={false} className="w-16" />
          </div>
          {dragLabel && (
            <span className="whitespace-nowrap border-2 border-ink bg-cream px-2 py-0.5 font-hand text-xs font-bold leading-4 text-ink">
              {dragLabel}
            </span>
          )}
        </div>
      )}

      {/* Auto-save restored this match after a reload. */}
      {showRestored && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-3">
          <div
            role="status"
            aria-live="polite"
            className="toast-pop border-[3px] border-ink bg-mustard px-4 py-2 font-hand text-sm font-bold text-ink"
          >
            Match restored
          </div>
        </div>
      )}

      <ControlsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <NewGameDialog
        open={confirmNewGame}
        onKeepPlaying={handleKeepPlaying}
        onConfirm={handleConfirmNewGame}
      />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {summary && (
        <SummaryDialog
          summary={summary}
          gameOver={gameOver}
          onNextHand={handleNextHand}
          onNewGame={handleNewGame}
        />
      )}
    </div>
  );
}
