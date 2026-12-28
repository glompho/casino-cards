import { cardLabel, cardPoints } from '../game/cards';
import type { Card } from '../game/cards';
import type { Build } from '../game/types';
import { PlayingCard } from './CardView';

/** A face-up loose table card. Highlighted cards sit in a solid mustard block. */
export function LooseCard({
  card,
  highlighted,
  dropHovered = false,
}: {
  card: Card;
  highlighted: boolean;
  dropHovered?: boolean;
}) {
  return (
    <div
      data-loose-id={card.id}
      className={`border-[3px] p-1 transition-transform duration-100 ${
        highlighted ? '-translate-y-1 border-ink bg-mustard' : 'border-transparent'
      } ${dropHovered ? 'drop-hover' : ''}`}
    >
      <PlayingCard card={card} className="w-12 sm:w-14 lg:w-16" />
    </div>
  );
}

/** A build: a cream placard with a bold ink frame and a hand-lettered value tag. */
export function BuildView({
  build,
  highlighted,
  isYours,
  dropHovered = false,
}: {
  build: Build;
  highlighted: boolean;
  isYours: boolean;
  dropHovered?: boolean;
}) {
  // Cards in a build overlap, so scoring cards and spades are summarised in a
  // chip row instead of on each hidden corner.
  const pointCards = build.cards.filter((c) => cardPoints(c) > 0);
  const spadeCount = build.cards.filter((c) => c.suit === 'S').length;

  return (
    <div
      data-build-id={build.id}
      className={`border-[3px] p-1 transition-transform duration-100 ${
        highlighted ? '-translate-y-1 border-ink bg-mustard' : 'border-transparent'
      } ${dropHovered ? 'drop-hover' : ''}`}
    >
      <div className="relative border-[3px] border-ink bg-cream px-1.5 pb-1.5 pt-5 sm:px-2 sm:pb-2">
        <div
          className={`absolute -top-3 left-1/2 flex -translate-x-1/2 -rotate-1 items-center gap-1 whitespace-nowrap border-2 border-ink px-2 py-0.5 font-hand text-[11px] font-bold leading-4 ${
            isYours ? 'bg-mustard text-ink' : 'bg-teal text-cream'
          }`}
        >
          Build {build.value}
          <span className={isYours ? 'font-normal' : 'font-normal text-sky'}>
            · {build.multiple ? 'multiple' : 'single'}
          </span>
        </div>

        <div className="flex -space-x-4 sm:-space-x-5">
          {build.cards.map((c, i) => (
            <PlayingCard
              key={c.id}
              card={c}
              showMarkers={false}
              className="w-9 sm:w-10 lg:w-11"
              style={{ zIndex: i + 1 }}
            />
          ))}
        </div>

        {(pointCards.length > 0 || spadeCount > 0) && (
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1">
            {pointCards.map((c) => (
              <span
                key={c.id}
                title={`${cardLabel(c)}: worth ${cardPoints(c)} point${cardPoints(c) === 1 ? '' : 's'} if captured`}
                className="border-2 border-ink bg-vermilion px-1 font-hand text-[10px] font-bold leading-4 text-cream"
              >
                +{cardPoints(c)}
              </span>
            ))}
            {spadeCount > 0 && (
              <span
                title={`${spadeCount} spade${spadeCount === 1 ? '' : 's'} in this build`}
                className="border-2 border-ink bg-mustard px-1 font-hand text-[10px] font-bold leading-4 text-ink"
              >
                ♠{spadeCount > 1 ? ` ×${spadeCount}` : ''}
              </span>
            )}
          </div>
        )}

        <div className="mt-1 text-center font-hand text-[11px] font-bold leading-4">
          <span className={isYours ? 'text-vermilion' : 'text-teal'}>{isYours ? 'Yours' : "Bot's"}</span>
          <span className="font-normal text-muted"> · {build.cards.length} cards</span>
        </div>
      </div>
    </div>
  );
}
