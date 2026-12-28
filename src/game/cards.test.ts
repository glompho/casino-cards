import { describe, expect, it } from 'vitest';
import {
  cardAssetFile,
  cardLabel,
  cardPoints,
  createDeck,
  handValue,
  handValueCounts,
  SCORE_POINTS,
  sortCards,
  tableValue,
} from './cards';
import { c, cs } from './testUtils';

/* ------------------------------------------------------------------ */
/* Cards                                                                */
/* ------------------------------------------------------------------ */

describe('cards and Royal values', () => {
  it('builds a unique 52-card deck', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((x) => x.id)).size).toBe(52);
    expect(sortCards(cs('KH 2C AS 10D')).map((x) => x.id)).toEqual(['AS', '2C', '10D', 'KH']);
  });

  it('gives high in-hand values to A (14), 2♠ (15) and 10♦ (16), with low table values', () => {
    expect(handValue(c('AS'))).toBe(14);
    expect(tableValue(c('AS'))).toBe(1);
    expect(handValue(c('2S'))).toBe(15);
    expect(tableValue(c('2S'))).toBe(2);
    expect(handValue(c('10D'))).toBe(16);
    expect(tableValue(c('10D'))).toBe(10);
    // Other cards have the same value in hand and on the table.
    expect(handValue(c('10H'))).toBe(10);
    expect(tableValue(c('10H'))).toBe(10);
    expect(handValue(c('2C'))).toBe(2);
    expect(tableValue(c('2C'))).toBe(2);
    expect(handValue(c('JH'))).toBe(11);
    expect(handValue(c('QC'))).toBe(12);
    expect(handValue(c('KD'))).toBe(13);
    for (const code of ['JH', 'QC', 'KD', '9H', '3D']) {
      expect(tableValue(c(code))).toBe(handValue(c(code)));
    }
  });

  it('keeps the scoring values and asset names', () => {
    expect(SCORE_POINTS).toEqual({
      mostCards: 3,
      mostSpades: 1,
      ace: 1,
      bigCasino: 2,
      littleCasino: 1,
      sweep: 1,
    });
    expect(cardPoints(c('AH'))).toBe(SCORE_POINTS.ace);
    expect(cardPoints(c('10D'))).toBe(SCORE_POINTS.bigCasino);
    expect(cardPoints(c('2S'))).toBe(SCORE_POINTS.littleCasino);
    expect(cardPoints(c('KS'))).toBe(0);
    expect(cardLabel(c('10D'))).toBe('10♦');
    expect(cardAssetFile(c('10D'))).toBe('TD.svg');
    expect(cardAssetFile(c('AS'))).toBe('AS.svg');
  });

  it('derives hand-value multiplicities from the deck', () => {
    const counts = handValueCounts();
    expect(counts[15]).toBe(1); // 2♠ is the only 15
    expect(counts[16]).toBe(1); // 10♦ is the only 16
    expect(counts[14]).toBe(4); // aces
    expect(counts[2]).toBe(3); // 2♠ counts 15 in hand
    expect(counts[10]).toBe(3); // 10♦ counts 16 in hand
    expect(counts[7]).toBe(4);
    expect(Object.values(counts).reduce((sum, n) => sum + n, 0)).toBe(52);
  });
});
