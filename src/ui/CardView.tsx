import type { CSSProperties } from 'react';
import { cardAssetFile, cardLabel, cardPoints, createDeck } from '../game/cards';
import type { Card } from '../game/cards';

const CARD_BASE = `${import.meta.env.BASE_URL}cards/`;
const CARD_BACK_URL = `${CARD_BASE}back.svg`;

function cardImageUrl(card: Card): string {
  return `${CARD_BASE}${cardAssetFile(card)}`;
}

let preloaded = false;

/**
 * Warm the browser cache for every card face and the back so newly dealt or
 * played cards paint immediately instead of waiting on their first fetch.
 */
export function preloadCardImages(): void {
  if (preloaded || typeof window === 'undefined') return;
  preloaded = true;
  for (const url of [...createDeck().map(cardImageUrl), CARD_BACK_URL]) {
    const img = new Image();
    img.src = url;
  }
}

interface PlayingCardProps {
  card: Card;
  className?: string;
  style?: CSSProperties;
  /** Show the scoring (+1/+2) and spade badges on the card. */
  showMarkers?: boolean;
}

/**
 * A face-up card: flat art in a thick ink frame with square corners.
 * Scoring cards (aces, 10♦, 2♠) carry a vermilion "+1"/"+2" badge and every
 * spade carries a mustard "♠" badge; both are flat bordered tags, no shadows.
 */
export function PlayingCard({ card, className = '', style, showMarkers = true }: PlayingCardProps) {
  const points = cardPoints(card);
  const isSpade = card.suit === 'S';
  return (
    <span className={`relative block shrink-0 ${className}`} style={style}>
      <img
        src={cardImageUrl(card)}
        alt={cardLabel(card)}
        draggable={false}
        className="block aspect-[223/324] w-full select-none rounded-none border-[3px] border-ink bg-white"
      />
      {showMarkers && points > 0 && (
        <span
          data-marker="points"
          aria-hidden="true"
          title={`${cardLabel(card)}: worth ${points} point${points === 1 ? '' : 's'} if captured`}
          className="pointer-events-none absolute -right-2 -top-2 z-10 grid h-[22px] min-w-[22px] rotate-[5deg] place-items-center border-2 border-ink bg-vermilion px-1 font-hand text-xs font-bold leading-none text-cream"
        >
          +{points}
        </span>
      )}
      {showMarkers && isSpade && (
        <span
          data-marker="spade"
          aria-hidden="true"
          title={`${cardLabel(card)}: counts as a spade (most spades scores 1 point)`}
          className="pointer-events-none absolute -bottom-2 -left-2 z-10 grid h-[21px] min-w-[21px] -rotate-[6deg] place-items-center border-2 border-ink bg-mustard px-1 font-hand text-[13px] font-bold leading-none text-ink"
        >
          ♠
        </span>
      )}
    </span>
  );
}

interface CardBackProps {
  className?: string;
  style?: CSSProperties;
}

/** A face-down card in the same thick ink frame. */
export function CardBack({ className = '', style }: CardBackProps) {
  return (
    <img
      src={CARD_BACK_URL}
      alt="Face-down card"
      draggable={false}
      style={style}
      className={`block aspect-[223/324] shrink-0 select-none rounded-none border-[3px] border-ink bg-white ${className}`}
    />
  );
}
