/**
 * Card primitives. Ranks are 1 (ace) through 13 (king). Game values are defined
 * by handValue (the value a card has while played from hand or held to claim a
 * build) and tableValue (the value a loose card has once it is on the table).
 */

export type Suit = 'S' | 'H' | 'D' | 'C';

export interface Card {
  /** Stable id such as "AS", "10D", "KH" — also the SVG asset filename. */
  id: string;
  rank: number;
  suit: Suit;
}

export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];

export const SUIT_SYMBOLS: Record<Suit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function rankLabel(rank: number): string {
  return RANK_LABELS[rank] ?? String(rank);
}

export function makeCard(rank: number, suit: Suit): Card {
  return { id: `${rankLabel(rank)}${suit}`, rank, suit };
}

/** A fresh, ordered 52-card deck. Suits are grouped, ranks ascending. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of ['S', 'H', 'C', 'D'] as const) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push(makeCard(rank, suit));
    }
  }
  return deck;
}

/** Highest possible value of a card or build (the 10♦ when played from hand). */
export const MAX_VALUE = 16;
/** A build must be capturable by a card in hand, so its value is at least 2. */
export const MIN_BUILD_VALUE = 2;

/**
 * Value of a card while it is played from hand or held to claim a build:
 * ace 14, 2♠ 15, 10♦ 16, 2–10 pip value, jack 11, queen 12, king 13.
 * A played card keeps this value for the whole play (capture, build, add or
 * raise); only once it is trailed does it become a table card worth tableValue.
 */
export function handValue(card: Card): number {
  if (card.rank === 1) return 14;
  if (card.rank === 2 && card.suit === 'S') return 15; // 2♠
  if (card.rank === 10 && card.suit === 'D') return 16; // 10♦
  return card.rank; // 2–10 pips, jack 11, queen 12, king 13
}

/**
 * Value of a loose card on the table: ace 1, 2♠ 2, 10♦ 10, 2–10 pip value,
 * jack 11, queen 12, king 13.
 */
export function tableValue(card: Card): number {
  return card.rank;
}

/** Sum of loose table cards at their table values. */
export function tableTotal(cards: readonly Card[]): number {
  return cards.reduce((sum, card) => sum + tableValue(card), 0);
}

/**
 * Value of a played card together with loose table cards: the played card counts
 * its hand value, loose cards count their table values.
 */
export function buildTotal(played: Card, loose: readonly Card[]): number {
  return handValue(played) + tableTotal(loose);
}

/** True once a build holds more than one group of its announced value. */
export function isMultipleBuild(played: Card, loose: readonly Card[], value: number): boolean {
  return buildTotal(played, loose) / value > 1;
}

/** How many cards in a full deck share each in-hand value (e.g. 15 → 1, 2 → 3). */
export function handValueCounts(): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const card of createDeck()) {
    const value = handValue(card);
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

export function cardLabel(card: Card): string {
  return `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

/** Text form of a card id, e.g. "10D" -> "10♦". */
export function labelFromId(id: string): string {
  const suit = id.slice(-1) as Suit;
  return `${id.slice(0, -1)}${SUIT_SYMBOLS[suit] ?? suit}`;
}

/**
 * SVG asset filename in public/cards/. The deck names tens with a T
 * ("TD.svg"), while card ids keep "10D" for readability.
 */
export function cardAssetFile(card: Card): string {
  return `${card.id.replace(/^10/, 'T')}.svg`;
}

/**
 * Point values in the hand-scoring table: most cards, most spades, each ace,
 * 10♦ (Big Casino), 2♠ (Little Casino) and each sweep.
 */
export const SCORE_POINTS = {
  mostCards: 3,
  mostSpades: 1,
  ace: 1,
  bigCasino: 2,
  littleCasino: 1,
  sweep: 1,
} as const;

export function isAce(card: Card): boolean {
  return card.rank === 1;
}

export function isBigCasino(card: Card): boolean {
  return card.rank === 10 && card.suit === 'D';
}

export function isLittleCasino(card: Card): boolean {
  return card.rank === 2 && card.suit === 'S';
}

/** Points a card is worth in the scoring table (not counting most-cards/most-spades/sweeps). */
export function cardPoints(card: Card): number {
  if (isAce(card)) return SCORE_POINTS.ace;
  if (isBigCasino(card)) return SCORE_POINTS.bigCasino;
  if (isLittleCasino(card)) return SCORE_POINTS.littleCasino;
  return 0;
}

/** Display order: numeral value first (A low), faces last; suit breaks ties. */
export function sortCards(cards: readonly Card[]): Card[] {
  const suitOrder: Record<Suit, number> = { S: 0, H: 1, D: 2, C: 3 };
  return [...cards].sort((a, b) => a.rank - b.rank || suitOrder[a.suit] - suitOrder[b.suit]);
}
