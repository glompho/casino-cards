import type { ReactNode } from 'react';

interface MetaLineProps {
  pile: number;
  sweeps: number;
  dealer: boolean;
  status?: ReactNode;
}

/** Dealer badge, pile size, sweep count and optional turn status for one player. */
export function MetaLine({ pile, sweeps, dealer, status }: MetaLineProps) {
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-4 text-muted">
      {dealer && (
        <span className="inked-thin bg-mustard px-1.5 font-hand text-[10px] font-bold leading-4 text-ink">
          Dealer
        </span>
      )}
      <span>
        Pile <b className="font-bold tabular-nums text-ink">{pile}</b>
      </span>
      <span className="text-ink">·</span>
      <span>
        Sweeps <b className={`font-bold tabular-nums ${sweeps > 0 ? 'text-vermilion' : 'text-ink'}`}>{sweeps}</b>
      </span>
      {status ? (
        <>
          <span className="text-ink">·</span>
          {status}
        </>
      ) : null}
    </div>
  );
}
