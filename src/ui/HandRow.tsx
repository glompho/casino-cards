import { cardLabel, cardPoints } from '../game/cards';
import type { Card } from '../game/cards';
import { PlayingCard } from './CardView';

interface HandRowProps {
  hand: readonly Card[];
  yourTurn: boolean;
  selectedId: string | null;
  actionableCardIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

/**
 * The human player's hand. Mustard frame = has a non-trail play; vermilion
 * frame = selected. Keys 1–4 pick the matching card while it is your turn.
 */
export function HandRow({ hand, yourTurn, selectedId, actionableCardIds, onToggle }: HandRowProps) {
  return (
    <div className="mt-2 flex justify-center gap-2 sm:gap-3">
      {hand.map((card, index) => {
        const selected = selectedId === card.id;
        const actionable = yourTurn && actionableCardIds.has(card.id);
        const pts = cardPoints(card);
        const label = `${cardLabel(card)}${selected ? ', selected' : actionable ? ', has other plays' : ''}${
          pts > 0 ? `, scores ${pts} point${pts === 1 ? '' : 's'}` : ''
        }${card.suit === 'S' ? ', spade' : ''}`;
        return (
          <button
            key={card.id}
            type="button"
            data-hand-card=""
            disabled={!yourTurn}
            aria-pressed={selected}
            aria-label={label}
            aria-keyshortcuts={index < 4 ? String(index + 1) : undefined}
            onClick={() => onToggle(card.id)}
            className={`border-[3px] p-1 transition-transform duration-100 active:scale-[0.96] active:duration-75 ${
              selected
                ? '-translate-y-2 border-ink bg-vermilion'
                : actionable
                  ? 'border-ink bg-mustard hover:-translate-y-1'
                  : `border-transparent ${yourTurn ? 'hover:-translate-y-1' : ''}`
            }`}
          >
            <PlayingCard card={card} className="w-[2.95rem] sm:w-[3.8rem] lg:w-[4.4rem]" />
          </button>
        );
      })}
      {hand.length === 0 && (
        <p className="py-6 font-hand text-sm font-bold text-muted">
          No cards in hand — waiting for the next deal.
        </p>
      )}
    </div>
  );
}
