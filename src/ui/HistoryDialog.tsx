import { useEffect, useMemo, useRef, useState } from 'react';
import { labelFromId } from '../game/cards';
import type { Card } from '../game/cards';
import { replayHand, reviewDetail } from '../game/history';
import type { HandReplayFrame } from '../game/history';
import { HUMAN } from '../game/types';
import type { CassinoState, HandArchive, HandSummary, PlayerId } from '../game/types';
import { PlayingCard } from './CardView';
import { BuildView, LooseCard } from './TablePieces';

interface HistoryDialogProps {
  /** Completed hands only (each has a non-null summary). */
  archives: HandArchive[];
  lastSummary: HandSummary | null;
  onOpenSummary: (summary: HandSummary) => void;
  onClose: () => void;
}

function findCardInState(state: CassinoState, id: string): Card | undefined {
  for (const player of ['0', '1'] as const) {
    const inHand = state.hands[player].find((c) => c.id === id);
    if (inHand) return inHand;
    const inPile = state.captured[player].find((c) => c.id === id);
    if (inPile) return inPile;
  }
  const loose = state.table.loose.find((c) => c.id === id);
  if (loose) return loose;
  for (const build of state.table.builds) {
    const inBuild = build.cards.find((c) => c.id === id);
    if (inBuild) return inBuild;
  }
  return undefined;
}

function PlayerPileLine({ player, frame }: { player: PlayerId; frame: HandReplayFrame }) {
  const state = frame.after;
  const isYou = player === HUMAN;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-2 border-ink bg-cream px-2.5 py-1.5">
      <span className={`border-2 border-ink px-1.5 font-hand text-[11px] font-bold leading-4 ${isYou ? 'bg-vermilion text-cream' : 'bg-teal text-cream'}`}>
        {isYou ? 'You' : 'Bot'}
      </span>
      <span className="font-hand text-xs font-bold text-ink">
        Pile <b className="tabular-nums">{state.captured[player].length}</b>
      </span>
      <span className="text-ink">·</span>
      <span className="font-hand text-xs font-bold text-ink">
        Sweeps <b className="tabular-nums">{state.sweeps[player]}</b>
      </span>
      <span className="text-ink">·</span>
      <span className="font-hand text-xs font-bold text-ink">
        Score <b className="tabular-nums">{state.matchScore[player]}</b>
      </span>
    </div>
  );
}

/**
 * Right-side move history drawer (full-height sheet on phones). Only completed
 * hands are listed. Selecting a play switches the drawer to a read-only board
 * replay with previous/next stepping through the hand.
 */
export function HistoryDialog({ archives, lastSummary, onOpenSummary, onClose }: HistoryDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const logScrollRef = useRef<number | null>(null);
  const returnFocusKeyRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [selected, setSelected] = useState<{ archive: HandArchive; index: number } | null>(null);
  const archiveForReview = selected?.archive ?? null;
  const frames = useMemo(() => (archiveForReview ? replayHand(archiveForReview) : []), [archiveForReview]);
  const reviewArchiveRef = useRef<HandArchive | null>(null);

  // Focus the close button on open; hand focus back to the trigger on close.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // Scroll to the latest play on open; restore the log position and row focus
  // after returning from a review.
  useEffect(() => {
    const list = listRef.current;
    if (selected) {
      if (list) list.scrollTop = 0;
      if (reviewArchiveRef.current !== selected.archive) {
        reviewArchiveRef.current = selected.archive;
        backRef.current?.focus();
      }
      return;
    }
    reviewArchiveRef.current = null;
    if (!list) return;
    if (logScrollRef.current !== null) list.scrollTop = logScrollRef.current;
    else list.scrollTop = list.scrollHeight;
    const rowKey = returnFocusKeyRef.current;
    if (rowKey) {
      returnFocusKeyRef.current = null;
      list.querySelector<HTMLButtonElement>(`[data-history-row="${rowKey}"]`)?.focus();
    }
  }, [selected]);

  const openReview = (archive: HandArchive, index: number) => {
    logScrollRef.current = listRef.current?.scrollTop ?? null;
    returnFocusKeyRef.current = `${archive.handNumber}:${index}`;
    setSelected({ archive, index });
  };

  const currentIndex = selected ? Math.max(0, Math.min(selected.index, frames.length - 1)) : 0;
  const frame = selected ? frames[currentIndex] : undefined;
  const detail = frame ? reviewDetail(frame) : undefined;

  const step = (delta: number) => {
    setSelected((current) => {
      if (!current) return current;
      const nextIndex = Math.max(0, Math.min(frames.length - 1, current.index + delta));
      return { ...current, index: nextIndex };
    });
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the backdrop is a pointer-only convenience; Escape also closes.
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/75"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-title"
        className={`flex h-full w-full flex-col overflow-hidden border-l-4 border-ink bg-cream text-ink ${
          selected ? 'sm:max-w-2xl' : 'sm:max-w-md'
        }`}
      >
        {/* Header */}
        <div className="shrink-0 border-b-4 border-ink bg-paper px-4 py-3 sm:px-5 sm:py-4">
          {selected && frame && detail ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <button
                  ref={backRef}
                  type="button"
                  onClick={() => setSelected(null)}
                  className="border-[3px] border-ink bg-cream px-3 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard"
                >
                  ← Back to log
                </button>
                <button
                  type="button"
                  onClick={() => onCloseRef.current()}
                  className="shrink-0 border-[3px] border-ink bg-cream px-3 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard"
                >
                  Close
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="font-hand text-xs font-bold uppercase tracking-wider text-vermilion">
                    Hand {selected.archive.handNumber} · Play {currentIndex + 1} of {frames.length}
                  </p>
                  <h2 id="history-title" className="mt-0.5 font-hand text-xl font-bold leading-tight text-ink">
                    Play review
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    disabled={currentIndex === 0}
                    className="border-[3px] border-ink bg-cream px-2.5 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard disabled:cursor-default disabled:opacity-40 disabled:hover:bg-cream"
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    disabled={currentIndex >= frames.length - 1}
                    className="border-[3px] border-ink bg-cream px-2.5 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard disabled:cursor-default disabled:opacity-40 disabled:hover:bg-cream"
                  >
                    Next →
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-hand text-xs font-bold uppercase tracking-wider text-vermilion">Hand history</p>
                  <h2 id="history-title" className="mt-0.5 font-hand text-2xl font-bold leading-tight text-ink">
                    Move history
                  </h2>
                </div>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => onCloseRef.current()}
                  className="shrink-0 border-[3px] border-ink bg-cream px-3 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard"
                >
                  Close
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs leading-snug text-muted">
                  Completed hands only. Pick any play to replay the board.
                </p>
                {lastSummary && (
                  <button
                    type="button"
                    onClick={() => onOpenSummary(lastSummary)}
                    className="shrink-0 border-[3px] border-ink bg-mustard px-2.5 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-cream"
                  >
                    Last hand summary
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Scrollable body */}
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
          {selected && frame && detail ? (
            <div className="space-y-3 px-4 py-4 sm:px-5">
              <p className="border-[3px] border-ink bg-paper px-3 py-2 font-hand text-sm font-bold leading-snug text-ink">
                {frame.move.text}
              </p>

              <section className="border-[3px] border-ink bg-cream p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-hand text-sm font-bold text-ink">{detail.label}</h3>
                  {detail.sweep && (
                    <span className="border-2 border-ink bg-vermilion px-1.5 font-hand text-[10px] font-bold leading-4 text-cream">
                      sweep +1
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-muted">
                    {detail.cards.length} card{detail.cards.length === 1 ? '' : 's'} moved
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  {detail.cards.map((id) => {
                    const card = findCardInState(frame.before, id);
                    return card ? (
                      <div key={id} className="border-2 border-ink bg-paper p-0.5">
                        <PlayingCard card={card} showMarkers={false} className="w-9 sm:w-10" />
                      </div>
                    ) : (
                      <span key={id} className="font-hand text-sm font-bold text-ink">
                        {labelFromId(id)}
                      </span>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] leading-snug text-muted">
                  {detail.destination === 'pile'
                    ? 'These cards join the captured pile.'
                    : detail.destination === 'build'
                      ? 'These cards are locked into the build.'
                      : 'This card is now loose on the table.'}
                </p>
              </section>

              <div className="grid gap-2 sm:grid-cols-2">
                <PlayerPileLine player="0" frame={frame} />
                <PlayerPileLine player="1" frame={frame} />
              </div>

              <section>
                <h3 className="font-hand text-sm font-bold text-ink">
                  Bot&apos;s hand <span className="font-normal text-muted">(face up for review)</span>
                </h3>
                <div className="mt-1.5 flex min-h-[2.5rem] flex-wrap items-end gap-1.5 border-2 border-dashed border-line px-2 py-1.5">
                  {frame.after.hands['1'].length === 0 ? (
                    <span className="font-hand text-xs font-bold text-muted">empty</span>
                  ) : (
                    frame.after.hands['1'].map((card) => (
                      <PlayingCard key={card.id} card={card} showMarkers={false} className="w-8 sm:w-9" />
                    ))
                  )}
                </div>
              </section>

              <section>
                <h3 className="font-hand text-sm font-bold text-ink">
                  The table <span className="font-normal text-muted">(after this play)</span>
                </h3>
                <div className="mt-1.5 flex min-h-[6rem] flex-col items-center justify-center gap-4 border-[3px] border-ink bg-tableblue px-3 py-5">
                  {frame.after.table.loose.length === 0 && frame.after.table.builds.length === 0 ? (
                    <p className="font-hand text-sm font-bold text-cream">
                      {detail.sweep ? 'Sweep! The table is clear.' : 'The table is clear.'}
                    </p>
                  ) : (
                    <div className="flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-4">
                      {frame.after.table.loose.map((card) => (
                        <LooseCard
                          key={card.id}
                          card={card}
                          highlighted={detail.highlightedLoose.includes(card.id)}
                        />
                      ))}
                      {frame.after.table.builds.map((build) => (
                        <BuildView
                          key={build.id}
                          build={build}
                          highlighted={detail.highlightedBuilds.includes(build.id)}
                          isYours={build.lastAddedBy === HUMAN}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>

              <section>
                <h3 className="font-hand text-sm font-bold text-ink">
                  Your hand <span className="font-normal text-muted">(face up for review)</span>
                </h3>
                <div className="mt-1.5 flex min-h-[2.5rem] flex-wrap items-end gap-1.5 border-2 border-dashed border-line px-2 py-1.5">
                  {frame.after.hands['0'].length === 0 ? (
                    <span className="font-hand text-xs font-bold text-muted">empty</span>
                  ) : (
                    frame.after.hands['0'].map((card) => (
                      <PlayingCard key={card.id} card={card} showMarkers={false} className="w-8 sm:w-9" />
                    ))
                  )}
                </div>
              </section>
            </div>
          ) : (
            <div>
              {archives.map((archive) => {
                const summary = archive.summary;
                if (!summary) return null;
                return (
                  <section key={archive.handNumber} aria-labelledby={`history-hand-${archive.handNumber}`}>
                    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-mustard px-4 py-2 sm:px-5">
                      <div>
                        <h3
                          id={`history-hand-${archive.handNumber}`}
                          className="font-hand text-base font-bold leading-tight text-ink"
                        >
                          Hand {archive.handNumber}
                        </h3>
                        <p className="font-hand text-[11px] font-bold leading-tight text-ink">
                          You {summary.totals['0']} — Bot {summary.totals['1']}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenSummary(summary)}
                        className="shrink-0 border-2 border-ink bg-cream px-2 py-0.5 font-hand text-xs font-bold leading-5 text-ink hover:bg-paper"
                      >
                        Hand summary
                      </button>
                    </div>
                    <ol className="divide-y-2 divide-line">
                      {archive.moves.map((move, index) => {
                        const rowKey = `${archive.handNumber}:${index}`;
                        return (
                          <li key={move.moveNumber}>
                            <button
                              type="button"
                              data-history-row={rowKey}
                              onClick={() => openReview(archive, index)}
                              title="Review this play"
                              className="flex w-full items-start gap-2 px-4 py-2 text-left hover:bg-mustard/30 sm:px-5"
                            >
                              <span
                                className={`mt-0.5 shrink-0 border-2 border-ink px-1 font-hand text-[10px] font-bold leading-4 ${
                                  move.player === HUMAN
                                    ? 'bg-vermilion text-cream'
                                    : 'bg-teal text-cream'
                                }`}
                              >
                                {move.player === HUMAN ? 'You' : 'Bot'}
                              </span>
                              <span className="min-w-0 flex-1 font-hand text-sm font-bold leading-snug text-ink">
                                {move.text}
                              </span>
                              {move.swept && (
                                <span className="shrink-0 border-2 border-ink bg-vermilion px-1 font-hand text-[10px] font-bold leading-4 text-cream">
                                  sweep +1
                                </span>
                              )}
                              <span aria-hidden="true" className="shrink-0 font-hand text-base font-bold leading-none text-muted">
                                ›
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
