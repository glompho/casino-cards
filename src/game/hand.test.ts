import { describe, expect, it } from 'vitest';
import { createDeck, sortCards } from './cards';
import {
  applyHandPlay,
  createInitialState,
  decideWinner,
  finishHand,
  scoreHand,
  scoreHandWithResidue,
  startNextHand,
} from './hand';
import { TARGET_SCORE } from './types';
import type { CassinoState, PlayerId } from './types';
import { bld, c, cs, tbl } from './testUtils';

/* ------------------------------------------------------------------ */
/* Scoring and hand completion                                          */
/* ------------------------------------------------------------------ */

describe('scoring', () => {
  it('scores a full 52-card hand: 11 base points plus sweeps', () => {
    const all = createDeck();
    // Player 0: 27 cards — 7 spades (2S–8S), AH, AD, 10D, and 17 plain cards.
    // Player 1: the remaining 25 cards — 6 spades (AS, 9S–KS), AC and 18 plain cards.
    const p0Codes = [
      '2S', '3S', '4S', '5S', '6S', '7S', '8S',
      'AH', 'AD', '10D',
      '2H', '3H', '4H', '5H', '6H', '7H', '8H', '9H', '10H', 'JH', 'QH', 'KH',
      '2C', '3C', '4C', '5C', '6C',
    ];
    const p0Set = new Set(p0Codes);
    const P0 = all.filter((x) => p0Set.has(x.id));
    const P1 = all.filter((x) => !p0Set.has(x.id));
    expect(P0).toHaveLength(27);
    expect(P1).toHaveLength(25);
    expect(P0.filter((x) => x.suit === 'S')).toHaveLength(7);
    expect(P1.filter((x) => x.suit === 'S')).toHaveLength(6);
    expect(P1.filter((x) => x.rank === 1)).toHaveLength(2);
    expect(P0.filter((x) => x.rank === 1)).toHaveLength(2);

    const { points, breakdown } = scoreHand({ '0': P0, '1': P1 }, { '0': 2, '1': 0 });
    expect(breakdown['0']).toEqual({
      mostCards: 3,
      mostSpades: 1,
      aces: 2,
      bigCasino: 2,
      littleCasino: 1,
      sweeps: 2,
      total: 11,
    });
    expect(breakdown['1']).toEqual({
      mostCards: 0,
      mostSpades: 0,
      aces: 2,
      bigCasino: 0,
      littleCasino: 0,
      sweeps: 0,
      total: 2,
    });
    expect(points).toEqual({ '0': 11, '1': 2 });
  });

  it('awards nothing for ties in most cards or most spades', () => {
    // 11 cards each; 2 spades each; aces split 2–1; 10D to p0, 2S to p1.
    const p0 = cs('AH AD 10D 3S 4S 2C 3C 4C 5C 6C 7C');
    const p1 = cs('AC 2S 5S 2D 3D 4D 5D 6D 7D 8D 9D');
    const { breakdown, points } = scoreHand({ '0': p0, '1': p1 }, { '0': 0, '1': 0 });
    expect(breakdown['0']).toMatchObject({ mostCards: 0, mostSpades: 0, aces: 2, bigCasino: 2, littleCasino: 0, total: 4 });
    expect(breakdown['1']).toMatchObject({ mostCards: 0, mostSpades: 0, aces: 1, bigCasino: 0, littleCasino: 1, total: 2 });
    expect(points).toEqual({ '0': 4, '1': 2 });
  });

  it('decides the match at 21, with ties playing on and higher total winning', () => {
    expect(TARGET_SCORE).toBe(21);
    expect(decideWinner({ '0': 20, '1': 20 })).toBeNull();
    expect(decideWinner({ '0': 21, '1': 19 })).toBe('0');
    expect(decideWinner({ '0': 15, '1': 22 })).toBe('1');
    expect(decideWinner({ '0': 21, '1': 21 })).toBeNull();
    expect(decideWinner({ '0': 23, '1': 21 })).toBe('0');
    expect(decideWinner({ '0': 21, '1': 24 })).toBe('1');
  });

  it('scoreHandWithResidue adds loose cards and builds to the last capturer, not as a sweep', () => {
    const outcome = scoreHandWithResidue(
      { '0': cs('AH 10D'), '1': cs('2C') },
      { '0': 0, '1': 0 },
      tbl('5S 6S', [bld('b1', 7, false, '0', '3S 4S')]),
      '1',
    );
    expect(outcome.residueTo).toBe('1');
    expect(outcome.residueCards).toBe(4);
    expect(outcome.captured['1'].map((x) => x.id)).toEqual(['2C', '5S', '6S', '3S', '4S']);
    expect(outcome.captured['0'].map((x) => x.id)).toEqual(['AH', '10D']);
    expect(outcome.breakdown['1'].sweeps).toBe(0);

    const unclaimed = scoreHandWithResidue({ '0': [], '1': [] }, { '0': 0, '1': 0 }, tbl('5S'), null);
    expect(unclaimed.residueTo).toBeNull();
    expect(unclaimed.residueCards).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* Hand flow                                                            */
/* ------------------------------------------------------------------ */

function stateWith(overrides: Partial<CassinoState>): CassinoState {
  const base = createInitialState(createDeck(), '1');
  return { ...base, ...overrides };
}

describe('hand flow', () => {
  it('finishHand gives the residue to the last capturer without a sweep point', () => {
    const filler0 = createDeck().filter((x) => x.suit === 'H' || x.suit === 'D').slice(0, 10);
    const filler1 = createDeck().filter((x) => x.suit === 'C').slice(0, 6);
    const G = stateWith({
      captured: { '0': filler0, '1': filler1 },
      sweeps: { '0': 1, '1': 0 },
      lastCapturer: '1',
      table: { loose: cs('5S 6S'), builds: [bld('b1', 7, false, '0', '3S 4S')] },
      matchScore: { '0': 0, '1': 0 },
    });
    const done = finishHand(G);
    expect(done.handComplete).toBe(true);
    expect(done.table).toEqual({ loose: [], builds: [] });
    expect(done.captured['1']).toHaveLength(6 + 4);
    expect(done.captured['0']).toHaveLength(10);
    expect(done.sweeps).toEqual({ '0': 1, '1': 0 });
    expect(done.lastHand?.residueTo).toBe('1');
    expect(done.lastHand?.residueCards).toBe(4);
    expect(done.lastHand?.breakdown['0'].mostCards).toBe(0);
    expect(done.lastHand?.breakdown['1'].mostCards).toBe(0);
    expect(done.lastHand?.breakdown['1'].mostSpades).toBe(1);
    expect(done.lastHand?.breakdown['0'].mostSpades).toBe(0);
    expect(done.lastHand?.breakdown['0'].sweeps).toBe(1);
    expect(done.matchScore).toEqual(done.lastHand?.totals);
    expect(done.winner).toBeNull();
    expect(done.handHistory).toHaveLength(1);
    expect(done.captured['1'].slice(-4).map((x) => x.id)).toEqual(['5S', '6S', '3S', '4S']);
  });

  it('finishHand leaves the residue unclaimed when nobody ever captured', () => {
    const G = stateWith({
      captured: { '0': [], '1': [] },
      lastCapturer: null,
      table: { loose: cs('5S 6H'), builds: [] },
    });
    const done = finishHand(G);
    expect(done.captured).toEqual({ '0': [], '1': [] });
    expect(done.lastHand?.residueTo).toBeNull();
    expect(done.lastHand?.residueCards).toBe(2);
    expect(done.lastHand?.points).toEqual({ '0': 0, '1': 0 });
  });

  it('sets the winner when a hand takes a player to 21+', () => {
    const G = stateWith({
      matchScore: { '0': 16, '1': 10 },
      captured: { '0': cs('AH AD 10D 2S AS AC'), '1': cs('2C 3C 4C') },
      lastCapturer: '0',
      table: { loose: [], builds: [] },
    });
    const done = finishHand(G);
    expect(done.lastHand?.points['0']).toBe(11);
    expect(done.matchScore['0']).toBe(27);
    expect(done.winner).toBe('0');
    expect(done.lastHand?.winner).toBe('0');
  });

  it('deals four new cards each after both hands are empty, then finishes the hand', () => {
    let G = stateWith({
      hands: { '0': cs('2H 3H 4H 5H'), '1': cs('2C 3C 4C 5C') },
      deck: sortCards(
        createDeck().filter((x) => !cs('2H 3H 4H 5H 2C 3C 4C 5C 5S 6S 7S 8S').some((y) => y.id === x.id)),
      ),
      table: tbl('5S 6S 7S 8S'),
    });
    expect(G.deck).toHaveLength(40);
    const trailOrder = ['2H', '2C', '3H', '3C', '4H', '4C', '5H', '5C'];
    for (let i = 0; i < trailOrder.length; i++) {
      const player: PlayerId = i % 2 === 0 ? '0' : '1';
      G = applyHandPlay(G, player, { cardId: trailOrder[i], action: { type: 'trail' } });
    }
    expect(G.deck).toHaveLength(32);
    expect(G.hands['0']).toHaveLength(4);
    expect(G.hands['1']).toHaveLength(4);
    expect(G.notice).toBe('New deal — 4 cards each');
    expect(G.handComplete).toBe(false);
    expect(G.lastAction?.text).toBe('Bot trails 5♣.');
  });

  it('announces the last deal and completes the hand when the stock is empty', () => {
    const finalDeck = [c('2H'), c('3H'), c('4H'), c('5H'), c('2C'), c('3C'), c('4C'), c('5C')];
    let G = stateWith({
      hands: { '0': cs('6H 7H 8H 9H'), '1': cs('6C 7C 8C 9C') },
      deck: sortCards(finalDeck),
      table: tbl('2S 3S 4S'),
      captured: { '0': cs('AH AD 10D AS AC'), '1': cs('KH QH JH 10H') },
      lastCapturer: '0',
      handNumber: 6,
      matchScore: { '0': 5, '1': 3 },
    });
    for (let i = 0; i < 8; i++) {
      const p: PlayerId = i % 2 === 0 ? '0' : '1';
      G = applyHandPlay(G, p, { cardId: G.hands[p][0].id, action: { type: 'trail' } });
    }
    expect(G.deck).toHaveLength(0);
    expect(G.hands['0']).toHaveLength(4);
    expect(G.hands['1']).toHaveLength(4);
    expect(G.handComplete).toBe(false);
    expect(G.notice).toBe('Last deal — 4 cards each');

    for (let i = 0; i < 8 && !G.handComplete; i++) {
      const p: PlayerId = i % 2 === 0 ? '0' : '1';
      G = applyHandPlay(G, p, { cardId: G.hands[p][0].id, action: { type: 'trail' } });
    }
    expect(G.handComplete).toBe(true);
    expect(G.lastHand?.residueTo).toBe('0');
    expect(G.lastHand?.residueCards).toBe(19);
    expect(G.captured['0']).toHaveLength(5 + 19);
    expect(G.captured['1']).toHaveLength(4);
    expect(G.lastHand?.points).toEqual({ '0': 11, '1': 0 });
    expect(G.matchScore).toEqual({ '0': 16, '1': 3 });
    expect(G.winner).toBeNull();
  });

  it('startNextHand rotates the dealer and resets per-hand state', () => {
    const G0 = createInitialState(createDeck(), '1');
    expect(G0.dealer).toBe('1');
    expect(G0.playOrder).toEqual(['0', '1']);
    const G1 = startNextHand(
      { ...G0, handNumber: 1, matchScore: { '0': 12, '1': 7 }, handHistory: [], handComplete: true },
      createDeck(),
    );
    expect(G1.dealer).toBe('0');
    expect(G1.playOrder).toEqual(['1', '0']);
    expect(G1.handNumber).toBe(2);
    expect(G1.matchScore).toEqual({ '0': 12, '1': 7 });
    expect(G1.hands['0']).toHaveLength(4);
    expect(G1.hands['1']).toHaveLength(4);
    expect(G1.table.loose).toHaveLength(4);
    expect(G1.captured).toEqual({ '0': [], '1': [] });
    expect(G1.sweeps).toEqual({ '0': 0, '1': 0 });
    expect(G1.handComplete).toBe(false);
    expect(G1.notice).toContain('Bot leads hand 2');
  });
});
