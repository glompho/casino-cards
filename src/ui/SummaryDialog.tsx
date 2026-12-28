import { useEffect, useRef } from 'react';
import { SCORE_POINTS } from '../game/cards';
import type { HandSummary, ScoreBreakdown } from '../game/types';
import { HUMAN, TARGET_SCORE } from '../game/types';
import { Dialog } from './Dialog';

interface SummaryDialogProps {
  summary: HandSummary;
  gameOver: boolean;
  onNextHand: () => void;
  onNewGame: () => void;
}

const ROWS: { key: keyof Omit<ScoreBreakdown, 'total'>; label: string; hint?: string }[] = [
  { key: 'mostCards', label: 'Most cards', hint: `${SCORE_POINTS.mostCards} pts` },
  { key: 'mostSpades', label: 'Most spades', hint: `${SCORE_POINTS.mostSpades} pt` },
  { key: 'aces', label: 'Aces', hint: `${SCORE_POINTS.ace} each` },
  { key: 'bigCasino', label: 'Big Casino · 10♦', hint: `${SCORE_POINTS.bigCasino} pts` },
  { key: 'littleCasino', label: 'Little Casino · 2♠', hint: `${SCORE_POINTS.littleCasino} pt` },
  { key: 'sweeps', label: 'Sweeps', hint: `${SCORE_POINTS.sweep} each` },
];

const fmt = (n: number) => (n === 0 ? '–' : String(n));

export function SummaryDialog({ summary, gameOver, onNextHand, onNewGame }: SummaryDialogProps) {
  const youWon = summary.winner === HUMAN;
  const title = gameOver
    ? youWon
      ? 'You win the match!'
      : 'Bot wins the match'
    : `Hand ${summary.handNumber} complete`;
  const tiedAtTarget =
    !gameOver && summary.totals['0'] >= TARGET_SCORE && summary.totals['1'] >= TARGET_SCORE;

  // Move keyboard focus to the primary action when the summary opens.
  const primaryActionRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    primaryActionRef.current?.focus();
  }, []);

  return (
    <Dialog
      labelledBy="summary-title"
      header={
        <>
          <p className="font-hand text-xs font-bold uppercase tracking-wider text-vermilion">
            {gameOver ? 'Match complete' : `Hand ${summary.handNumber} scored`}
          </p>
          <h2 id="summary-title" className="mt-1 font-hand text-3xl font-bold leading-tight text-ink">
            {title}
          </h2>
          <p className="mt-1 text-sm font-bold text-muted">
            {gameOver
              ? `Final score — You ${summary.totals['0']} · Bot ${summary.totals['1']}`
              : `Match score — You ${summary.totals['0']} · Bot ${summary.totals['1']} · first to ${TARGET_SCORE}`}
          </p>
          {tiedAtTarget && (
            <p className="mt-2 border-2 border-ink bg-mustard px-3 py-1.5 font-hand text-sm font-bold leading-snug text-ink">
              Both players passed {TARGET_SCORE} with the same total — another hand decides the match.
            </p>
          )}
        </>
      }
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {gameOver ? (
            <button
              ref={primaryActionRef}
              type="button"
              onClick={onNewGame}
              className="border-[3px] border-ink bg-vermilion px-5 py-2 font-hand text-base font-bold leading-5 text-cream hover:bg-mustard hover:text-ink"
            >
              Play again
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNewGame}
                className="border-[3px] border-ink bg-cream px-4 py-2 font-hand text-base font-bold leading-5 text-ink hover:bg-mustard"
              >
                New match
              </button>
              <button
                ref={primaryActionRef}
                type="button"
                onClick={onNextHand}
                className="border-[3px] border-ink bg-vermilion px-5 py-2 font-hand text-base font-bold leading-5 text-cream hover:bg-mustard hover:text-ink"
              >
                Deal next hand
              </button>
            </>
          )}
        </div>
      }
    >
        <table className="w-full text-sm">
          <thead>
            <tr className="font-hand text-sm font-bold">
              <th className="pb-2 text-left text-muted">This hand</th>
              <th className="w-16 pb-2 text-right text-vermilion sm:w-20">You</th>
              <th className="w-16 pb-2 text-right text-teal sm:w-20">Bot</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="py-1.5 text-muted">Cards captured</td>
              <td className="py-1.5 text-right font-bold tabular-nums">{summary.cardCounts['0']}</td>
              <td className="py-1.5 text-right font-bold tabular-nums">{summary.cardCounts['1']}</td>
            </tr>
            {ROWS.map((row) => (
              <tr key={row.key} className="border-t-2 border-line">
                <td className="py-1.5">
                  {row.label}
                  {row.hint ? <span className="ml-2 text-xs text-muted">{row.hint}</span> : null}
                </td>
                <td className="py-1.5 text-right font-bold tabular-nums">
                  {fmt(summary.breakdown['0'][row.key])}
                </td>
                <td className="py-1.5 text-right font-bold tabular-nums">
                  {fmt(summary.breakdown['1'][row.key])}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-[3px] border-ink">
              <td className="pt-2.5 font-hand text-base font-bold">Hand points</td>
              <td className="pt-2 text-right font-hand text-2xl font-bold tabular-nums text-vermilion">
                {summary.points['0']}
              </td>
              <td className="pt-2 text-right font-hand text-2xl font-bold tabular-nums text-teal">
                {summary.points['1']}
              </td>
            </tr>
            <tr>
              <td className="pt-1 font-hand text-xs font-bold uppercase tracking-wider text-muted">
                Match total
              </td>
              <td
                className={`pt-1 text-right font-hand text-lg font-bold tabular-nums ${
                  summary.winner === '0' ? 'text-vermilion underline decoration-[3px] underline-offset-4' : 'text-ink'
                }`}
              >
                {summary.totals['0']}
              </td>
              <td
                className={`pt-1 text-right font-hand text-lg font-bold tabular-nums ${
                  summary.winner === '1' ? 'text-teal underline decoration-[3px] underline-offset-4' : 'text-ink'
                }`}
              >
                {summary.totals['1']}
              </td>
            </tr>
          </tfoot>
        </table>

        {summary.residueCards > 0 && (
          <p className="mt-4 border-2 border-ink bg-paper px-3 py-2 text-xs leading-relaxed text-ink">
            {summary.residueTo === null
              ? `${summary.residueCards} unclaimed cards were left on the table.`
              : `${summary.residueTo === HUMAN ? 'You' : 'The bot'} collected ${summary.residueCards} leftover table card${
                  summary.residueCards === 1 ? '' : 's'
                } as the last to capture (not a sweep).`}
          </p>
        )}
    </Dialog>
  );
}
