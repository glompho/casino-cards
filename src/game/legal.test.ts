import { describe, expect, it } from 'vitest';
import { applyPlayCore } from './apply';
import { chooseBotPlay } from './bot';
import type { BotView } from './bot';
import { makeCard } from './cards';
import type { Card } from './cards';
import {
  DEFAULT_PLAY_LIMITS,
  generateLegalPlays,
  generateLegalPlaysLimited,
  validatePlay,
} from './legal';
import { unionCollections } from './partitions';
import type { Play, TableState } from './types';
import { acts, bld, capture, core, cs, hasPlay, keys, playsFor, tbl } from './testUtils';

/* ------------------------------------------------------------------ */
/* Captures                                                             */
/* ------------------------------------------------------------------ */

describe('captures (Royal values: J 11, Q 12, K 13, played A 14)', () => {
  it('a king captures groups totalling 13, including any loose kings', () => {
    const table = tbl('10C 3D QD AC 6H 7S 9D KH');
    const hand = 'KS 4C';
    // 13-groups: K, 10+3, Q+A, 6+7. Any disjoint union of them.
    expect(hasPlay(hand, table, capture('KS', 'KH'))).toBe(true);
    expect(hasPlay(hand, table, capture('KS', 'KH 10C 3D'))).toBe(true);
    expect(hasPlay(hand, table, capture('KS', 'KH QD AC 6H 7S'))).toBe(true);
    expect(hasPlay(hand, table, capture('KS', '10C 3D QD AC 6H 7S'))).toBe(true);
    expect(hasPlay(hand, table, capture('KS', 'KH 10C 3D QD AC 6H 7S'))).toBe(true);
    // Non-13 totals and the leftover 9 are rejected.
    expect(hasPlay(hand, table, capture('KS', '9D'))).toBe(false);
    expect(hasPlay(hand, table, capture('KS', '10C 6H'))).toBe(false);
    expect(hasPlay(hand, table, capture('KS', '10C 3D 9D'))).toBe(false);
    expect(hasPlay(hand, table, capture('KS', 'KH 9D'))).toBe(false);
    expect(hasPlay(hand, table, capture('KS', 'KH 10C 3D QD AC 6H 7S 9D'))).toBe(false);
  });

  it('a queen captures groups totalling 12', () => {
    const table = tbl('JH AC 8D 4S 9C 3H 5D');
    const hand = 'QS 5C';
    // 12-groups: J+A, 8+4, 9+3.
    expect(hasPlay(hand, table, capture('QS', 'JH AC'))).toBe(true);
    expect(hasPlay(hand, table, capture('QS', '8D 4S 9C 3H'))).toBe(true);
    expect(hasPlay(hand, table, capture('QS', 'JH AC 8D 4S 9C 3H'))).toBe(true);
    expect(hasPlay(hand, table, capture('QS', 'JH'))).toBe(false);
    expect(hasPlay(hand, table, capture('QS', 'JH AC 5D'))).toBe(false);
    expect(hasPlay(hand, table, capture('QS', '8D 4S 5D'))).toBe(false);
    expect(hasPlay(hand, table, capture('QS', 'JH AC 8D 4S 9C 3H 5D'))).toBe(false);
  });

  it('a jack captures groups totalling 11', () => {
    const table = tbl('10H AC 7D 4S 6C 5D JS 2H');
    const hand = 'JH 2C';
    // 11-groups: J, 10+A, 7+4, 6+5.
    expect(hasPlay(hand, table, capture('JH', '10H AC'))).toBe(true);
    expect(hasPlay(hand, table, capture('JH', 'JS 10H AC 7D 4S 6C 5D'))).toBe(true);
    expect(hasPlay(hand, table, capture('JH', '10H'))).toBe(false);
    expect(hasPlay(hand, table, capture('JH', '7D 4S 6C'))).toBe(false);
    expect(hasPlay(hand, table, capture('JH', 'JS 2H'))).toBe(false);
    expect(hasPlay(hand, table, capture('JH', 'JS 10H AC 7D 4S 6C 5D 2H'))).toBe(false);
  });

  it('a played ace captures 14-groups with table aces counting 1, and never a lone table ace', () => {
    const table = tbl('KS AC QD 2C 7H 7S 4D 3H');
    const hand = 'AH 5C';
    // 14-groups: K+A (13+1), Q+2, 7+7, 7+4+3.
    expect(hasPlay(hand, table, capture('AH', 'KS AC'))).toBe(true); // 13 + 1
    expect(hasPlay(hand, table, capture('AH', 'QD 2C 7H 7S'))).toBe(true); // 12+2 and 7+7
    expect(hasPlay(hand, table, capture('AH', 'KS AC QD 2C'))).toBe(true); // K+A and Q+2
    expect(hasPlay(hand, table, capture('AH', '4D 3H 7H'))).toBe(true); // 4+3+7
    expect(hasPlay(hand, table, capture('AH', 'KS AC 7H 7S'))).toBe(true); // two 14-groups
    expect(hasPlay(hand, table, capture('AH', 'KS AC 7H 7S 4D 3H'))).toBe(false); // 13+1+7+7+4+3 = 35
    // A table ace is strictly worth 1: it is not a 14 by itself, and sums must
    // really be multiples of 14.
    expect(hasPlay(hand, table, capture('AH', 'AC'))).toBe(false);
    expect(hasPlay(hand, table, capture('AH', 'AC QD 2C'))).toBe(false); // 1+12+2 = 15
    expect(hasPlay(hand, table, capture('AH', 'AC 4D 3H 7S'))).toBe(false); // 1+4+3+7 = 15
    expect(hasPlay(hand, table, capture('AH', 'AC QD 2C 7H 7S'))).toBe(false); // 29
    expect(hasPlay(hand, table, capture('AH', 'KS'))).toBe(false);
    expect(hasPlay(hand, table, capture('AH', 'KS QD'))).toBe(false);
    expect(hasPlay(hand, table, capture('AH', 'QD 7H'))).toBe(false);
    expect(hasPlay(hand, table, capture('AH', 'KS 4D'))).toBe(false);
    expect(hasPlay(hand, table, capture('AH', 'KS AC QD 2C 7H 7S 4D 3H'))).toBe(false); // 49
  });

  it('treats table aces strictly as 1 for every capture', () => {
    const table = tbl('AS AC 6D 8H 9C');
    const hand = 'AH 2C';
    // Loose aces cannot be taken by a played ace on their own or tacked onto a group.
    expect(hasPlay(hand, table, capture('AH', 'AS'))).toBe(false);
    expect(hasPlay(hand, table, capture('AH', 'AS AC'))).toBe(false);
    expect(hasPlay(hand, table, capture('AH', 'AS AC 6D 8H'))).toBe(false); // 1+1+6+8 = 16
    expect(hasPlay(hand, table, capture('AH', 'AS 6D 8H'))).toBe(false); // 1+6+8 = 15
    expect(hasPlay(hand, table, capture('AH', 'AS AC 9C'))).toBe(false); // 1+1+9 = 11
    // 6 + 8 is the only 14-group here.
    expect(hasPlay(hand, table, capture('AH', '6D 8H'))).toBe(true);
    expect(hasPlay(hand, table, capture('AH', '9C'))).toBe(false);
    // For other cards, aces are 1 in sums too: K needs 13, so ace + 5 + 8 (14) fails.
    expect(hasPlay('KS 2C', tbl('AC 5D 8H 9S'), capture('KS', 'AC 5D 8H'))).toBe(false);
    expect(hasPlay('KS 2C', tbl('AC 5D 8H 9S'), capture('KS', '5D 8H'))).toBe(true);
    expect(hasPlay('KS 2C', tbl('AC 5D 8H 9S'), capture('KS', 'AC'))).toBe(false);
    expect(hasPlay('2H 2C', tbl('AS AC 8D'), capture('2H', 'AS AC'))).toBe(true); // 1 + 1
  });

  it('2♠ captures 15 and 10♦ captures 16 from hand; on the table they count 2 and 10', () => {
    // Played 2♠ = 15: 15-groups K+2, Q+3, 9+6.
    const t15 = tbl('KS 2H QD 3C 9S 6D AC');
    const h15 = '2S 10D 4H';
    expect(hasPlay(h15, t15, capture('2S', 'KS 2H'))).toBe(true);
    expect(hasPlay(h15, t15, capture('2S', 'QD 3C 9S 6D'))).toBe(true);
    expect(hasPlay(h15, t15, capture('2S', 'KS 2H QD 3C 9S 6D'))).toBe(true);
    expect(hasPlay(h15, t15, capture('2S', 'KS AC'))).toBe(false); // 14
    expect(hasPlay(h15, t15, capture('2S', 'KS'))).toBe(false);
    expect(hasPlay(h15, t15, capture('2S', 'KS 2H QD 3C 9S 6D AC'))).toBe(false); // 46

    // Played 10♦ = 16: 16-groups K+3, Q+4, 9+7.
    const t16 = tbl('KS 3H QD 4C 9S 7D 8C');
    const h16 = '10D 2C 4H';
    expect(hasPlay(h16, t16, capture('10D', 'KS 3H'))).toBe(true);
    expect(hasPlay(h16, t16, capture('10D', 'QD 4C 9S 7D'))).toBe(true);
    expect(hasPlay(h16, t16, capture('10D', 'KS 3H QD 4C 9S 7D'))).toBe(true);
    expect(hasPlay(h16, t16, capture('10D', 'QD 3H'))).toBe(false); // 15
    expect(hasPlay(h16, t16, capture('10D', 'KS 4C'))).toBe(false); // 17
    expect(hasPlay(h16, t16, capture('10D', 'KS 3H QD 4C 9S 7D 8C'))).toBe(false); // 56

    // On the table, 2♠ counts 2 and 10♦ counts 10.
    expect(hasPlay('QS KS 3C', tbl('10D 2S 5H'), capture('QS', '10D 2S'))).toBe(true); // 10 + 2 = 12
    expect(hasPlay('JS AC 3C', tbl('2S 9C 5H'), capture('JS', '2S 9C'))).toBe(true); // 2 + 9 = 11
    expect(hasPlay('KS QD 3C', tbl('10D 2S AS 5H'), capture('KS', '10D 2S AS'))).toBe(true); // 10 + 2 + 1 = 13
    expect(hasPlay('AH 2C 3D', tbl('10D 4C 5H'), capture('AH', '10D 4C'))).toBe(true); // 10 + 4 = 14
    expect(hasPlay('7S 2C 3D', tbl('2S 5H 9C'), capture('7S', '2S 5H'))).toBe(true); // 2 + 5 = 7
  });

  it('a numeral captures matching sets as before', () => {
    const table = tbl('7C 7D 3H 4S AC 6D 2C 8H');
    const hand = '7S QS';
    // 7-groups: 7, 7, 3+4, A+6.
    expect(hasPlay(hand, table, capture('7S', '7C 7D 3H 4S AC 6D'))).toBe(true);
    expect(hasPlay(hand, table, capture('7S', '7C 7D 3H 4S AC 6D 8H'))).toBe(false);
    expect(hasPlay(hand, table, capture('7S', '2C'))).toBe(false);
  });

  it('captures builds only at their announced value, alongside loose groups', () => {
    const b13 = bld('b13', 13, false, '1', '10C 3D');
    const b14 = bld('b14', 14, true, '1', 'KC AC QD 2C');
    const table = tbl('9S 4H 5D', [b13, b14]);
    const hand = 'KS AS QS 2C';
    // King takes the 13-build and/or the loose 9+4 group.
    expect(hasPlay(hand, table, capture('KS', '', ['b13']))).toBe(true);
    expect(hasPlay(hand, table, capture('KS', '9S 4H', ['b13']))).toBe(true);
    expect(hasPlay(hand, table, capture('KS', '9S 4H'))).toBe(true);
    expect(hasPlay(hand, table, capture('KS', '', ['b14']))).toBe(false);
    // Ace takes the 14-build; no loose 14-groups here.
    expect(hasPlay(hand, table, capture('AS', '', ['b14']))).toBe(true);
    expect(hasPlay(hand, table, capture('AS', '', ['b13']))).toBe(false);
    expect(hasPlay(hand, table, capture('AS', '5D', ['b14']))).toBe(false);
    // Queen and the 2 cannot touch either build or the loose cards.
    expect(hasPlay(hand, table, capture('QS', '', ['b13']))).toBe(false);
    expect(hasPlay(hand, table, capture('QS', '', ['b14']))).toBe(false);
    expect(acts(playsFor(hand, table), 'capture').filter((p) => p.cardId === 'QS')).toHaveLength(0);
    expect(acts(playsFor(hand, table), 'capture').filter((p) => p.cardId === '2C')).toHaveLength(0);
  });

  it('lets a played ace take a 14-build together with loose 14-groups', () => {
    const b14 = bld('b14', 14, false, '1', 'KC AC');
    const table = tbl('QH 2D 6S 8C 3H', [b14]);
    const hand = 'AS 7C';
    expect(hasPlay(hand, table, capture('AS', '', ['b14']))).toBe(true);
    expect(hasPlay(hand, table, capture('AS', 'QH 2D 6S 8C', ['b14']))).toBe(true);
    expect(hasPlay(hand, table, capture('AS', 'QH 2D 6S 8C'))).toBe(true);
    expect(hasPlay(hand, table, capture('AS', '3H', ['b14']))).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Building (rule 3)                                                    */
/* ------------------------------------------------------------------ */

describe('creating builds (any card; a played card keeps its hand value)', () => {
  it('counts a played ace as 14, not 1, in a build', () => {
    // An ace on a loose 4 cannot make a 5-build (14 + 4 = 18): no build at all.
    const t1 = tbl('4C');
    expect(hasPlay('AS 5D 9H', t1, { cardId: 'AS', action: { type: 'build', loose: ['4C'], value: 5 } })).toBe(false);
    expect(acts(playsFor('AS 5D 9H', t1), 'build').filter((p) => p.cardId === 'AS')).toHaveLength(0);

    // Played ace (14) + loose table ace (1) = single 15-build, holding 2♠.
    const t2 = tbl('AC');
    expect(hasPlay('AS 2S 4D', t2, { cardId: 'AS', action: { type: 'build', loose: ['AC'], value: 15 } })).toBe(true);
    expect(hasPlay('AS 2S 4D', t2, { cardId: 'AS', action: { type: 'build', loose: ['AC'], value: 14 } })).toBe(false);
    expect(hasPlay('AS 4D 5C', t2, { cardId: 'AS', action: { type: 'build', loose: ['AC'], value: 15 } })).toBe(false); // no 2♠ held
    expect(keys(acts(playsFor('AS 2S 4D', t2), 'build').filter((p) => p.cardId === 'AS'))).toEqual(['build|AS|15|AC']);

    // Played ace (14) + loose 2 = single 16-build, holding 10♦.
    expect(hasPlay('AS 10D 5C', tbl('2D'), { cardId: 'AS', action: { type: 'build', loose: ['2D'], value: 16 } })).toBe(true);
    expect(keys(acts(playsFor('AS 10D 5C', tbl('2D')), 'build').filter((p) => p.cardId === 'AS'))).toEqual(['build|AS|16|2D']);

    // Played ace (14) + a loose 14-group (K+A) = multiple 14-build, holding another ace.
    const t4 = tbl('KC AC');
    expect(hasPlay('AS AH 5C', t4, { cardId: 'AS', action: { type: 'build', loose: ['KC', 'AC'], value: 14 } })).toBe(true);
    expect(hasPlay('AS AH 5C', t4, { cardId: 'AS', action: { type: 'build', loose: ['KC'], value: 14 } })).toBe(false); // 14+13 = 27
    expect(hasPlay('AS AH 5C', t4, { cardId: 'AS', action: { type: 'build', loose: ['KC', 'AC'], value: 15 } })).toBe(false);
    expect(keys(acts(playsFor('AS AH 5C', t4), 'build').filter((p) => p.cardId === 'AS'))).toEqual(['build|AS|14|AC,KC']);
  });

  it('lets face cards, 2♠ and 10♦ build; 10♦ can never start a build', () => {
    // Jack on an ace = 12, holding a queen; queen on an ace = 13, holding a king.
    const t1 = tbl('AC');
    expect(hasPlay('JS QD KH', t1, { cardId: 'JS', action: { type: 'build', loose: ['AC'], value: 12 } })).toBe(true);
    expect(hasPlay('JS QD KH', t1, { cardId: 'QD', action: { type: 'build', loose: ['AC'], value: 13 } })).toBe(true);
    // King on an ace = 14, but no ace remains in hand (only J and Q).
    expect(hasPlay('JS QD KH', t1, { cardId: 'KH', action: { type: 'build', loose: ['AC'], value: 14 } })).toBe(false);
    expect(hasPlay('KS AS QD', t1, { cardId: 'KS', action: { type: 'build', loose: ['AC'], value: 14 } })).toBe(true);

    // Queen on a 2 = 14 (holding an ace); Jack on a 3 = 14.
    expect(hasPlay('QS AS 5C', tbl('2D'), { cardId: 'QS', action: { type: 'build', loose: ['2D'], value: 14 } })).toBe(true);
    expect(hasPlay('JS AS 5C', tbl('3H'), { cardId: 'JS', action: { type: 'build', loose: ['3H'], value: 14 } })).toBe(true);

    // King on a 2 = 15, holding 2♠; without 2♠ it is not allowed.
    expect(hasPlay('KS 2S 5C', tbl('2D'), { cardId: 'KS', action: { type: 'build', loose: ['2D'], value: 15 } })).toBe(true);
    expect(hasPlay('KS AS 5C', tbl('2D'), { cardId: 'KS', action: { type: 'build', loose: ['2D'], value: 15 } })).toBe(false);
    expect(hasPlay('KS 2S 5C', tbl('2D'), { cardId: 'KS', action: { type: 'build', loose: ['2D'], value: 14 } })).toBe(false);
    // King on a 3 = 16, holding 10♦.
    expect(hasPlay('KS 10D 5C', tbl('3H'), { cardId: 'KS', action: { type: 'build', loose: ['3H'], value: 16 } })).toBe(true);
    expect(hasPlay('KS 2S 5C', tbl('3H'), { cardId: 'KS', action: { type: 'build', loose: ['3H'], value: 16 } })).toBe(false);

    // Played 2♠ (15) + loose ace (1) = single 16-build, holding 10♦.
    expect(hasPlay('2S 10D 5C', tbl('AC'), { cardId: '2S', action: { type: 'build', loose: ['AC'], value: 16 } })).toBe(true);
    expect(keys(acts(playsFor('2S 10D 5C', tbl('AC')), 'build').filter((p) => p.cardId === '2S'))).toEqual(['build|2S|16|AC']);

    // Played 10♦ (16) can never start a build: no second 16-value card can be held.
    const t10 = tbl('KS 3D');
    expect(
      hasPlay('10D AS 2S 5C', t10, { cardId: '10D', action: { type: 'build', loose: ['KS', '3D'], value: 16 } }),
    ).toBe(false);
    expect(
      acts(playsFor('10D AS 2S 5C', tbl('AC 4C 7H 3D')), 'build').filter((p) => p.cardId === '10D'),
    ).toHaveLength(0);

    // "Building 8" by playing an 8 on a table 8: two 8-groups, needing a third 8 in hand.
    const t8 = tbl('8C 3D');
    expect(hasPlay('8H 8S QD', t8, { cardId: '8H', action: { type: 'build', loose: ['8C'], value: 8 } })).toBe(true);
    expect(hasPlay('8H QD 5S', t8, { cardId: '8H', action: { type: 'build', loose: ['8C'], value: 8 } })).toBe(false);
    expect(keys(acts(playsFor('8H 8S QD', t8), 'build').filter((p) => p.cardId === '8H'))).toEqual(['build|8H|8|8C']);

    // Multiple 12-build: Q, 7+5, J+A on the table while holding a second queen.
    const t12 = tbl('7C 5D JS AC');
    expect(
      hasPlay('QS QH 2C', t12, { cardId: 'QS', action: { type: 'build', loose: ['7C', '5D', 'JS', 'AC'], value: 12 } }),
    ).toBe(true);

    // Multiple 14-build with the played ace as its own 14-group: A + K+A on the table.
    expect(
      hasPlay('AS AH 5C', tbl('KC AC'), { cardId: 'AS', action: { type: 'build', loose: ['KC', 'AC'], value: 14 } }),
    ).toBe(true);
  });

  it('rejects build values outside 2..16 and builds without a capturing card', () => {
    const t = tbl('4C 6D');
    expect(
      validatePlay('0', cs('AS 9H'), t, { cardId: 'AS', action: { type: 'build', loose: ['4C'], value: 1 } }),
    ).toBe(false);
    expect(
      validatePlay('0', cs('AS 9H'), t, { cardId: 'AS', action: { type: 'build', loose: ['4C', '6D'], value: 17 } }),
    ).toBe(false);
    expect(
      validatePlay('0', cs('AS 9H'), t, { cardId: 'AS', action: { type: 'build', loose: ['4C', '6D'], value: 18 } }),
    ).toBe(false);
    // 6 + 7 = 13 needs a king in hand; holding only a queen does not do.
    expect(
      hasPlay('7H QS 2C', tbl('6D'), { cardId: '7H', action: { type: 'build', loose: ['6D'], value: 13 } }),
    ).toBe(false);
    expect(
      hasPlay('7H KS 2C', tbl('6D'), { cardId: '7H', action: { type: 'build', loose: ['6D'], value: 13 } }),
    ).toBe(true);
    // 15 is a legal value now, but only while holding 2♠.
    expect(
      hasPlay('7H 2S 9C', tbl('8D'), { cardId: '7H', action: { type: 'build', loose: ['8D'], value: 15 } }),
    ).toBe(true);
    expect(
      hasPlay('7H KS 9C', tbl('8D'), { cardId: '7H', action: { type: 'build', loose: ['8D'], value: 15 } }),
    ).toBe(false);
    // A build cannot be made from the played card alone.
    expect(hasPlay('AS 5D', tbl('4C'), { cardId: 'AS', action: { type: 'build', loose: [], value: 5 } })).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Adding to builds (rule 5.2)                                          */
/* ------------------------------------------------------------------ */

describe('adding a group at the current build value (rule 5.2)', () => {
  it('lets a matching face or loose helpers form a new group', () => {
    // Multiple 13-build: add a king as its own 13-group (holding the other king).
    const b13 = bld('b1', 13, false, '1', '10C 3D');
    const t = tbl('', [b13]);
    expect(hasPlay('KH KS 2C', t, { cardId: 'KH', action: { type: 'add', buildId: 'b1', loose: [], value: 13 } })).toBe(true);
    // A queen plus a loose ace makes 12 + 1 = 13.
    const t2 = tbl('AC', [b13]);
    expect(
      hasPlay('QS KH 4D', t2, { cardId: 'QS', action: { type: 'add', buildId: 'b1', loose: ['AC'], value: 13 } }),
    ).toBe(true);
    expect(
      hasPlay('QS KH 4D', t2, { cardId: 'QS', action: { type: 'add', buildId: 'b1', loose: [], value: 13 } }),
    ).toBe(false);
    // Adding the only king is illegal: nothing would remain to claim the build.
    expect(hasPlay('KH 2C', t, { cardId: 'KH', action: { type: 'add', buildId: 'b1', loose: [], value: 13 } })).toBe(false);
  });

  it('counts a played ace as 14, not 1, when adding a group', () => {
    // 14-build [K + A]: the played ace is itself a 14-group (holding another ace).
    const b14 = bld('b1', 14, false, '1', 'KC AC');
    const t = tbl('KH', [b14]);
    expect(hasPlay('AH AD 3C', t, { cardId: 'AH', action: { type: 'add', buildId: 'b1', loose: [], value: 14 } })).toBe(true);
    // Ace + loose king is 14 + 13 = 27, not a 14-group.
    expect(hasPlay('AH AD 3C', t, { cardId: 'AH', action: { type: 'add', buildId: 'b1', loose: ['KH'], value: 14 } })).toBe(false);
    expect(keys(acts(playsFor('AH AD 3C', t), 'add').filter((p) => p.cardId === 'AH'))).toEqual(['add|AH|b1|14||']);

    // A played ace can no longer join a 5-build with a loose 4.
    const b5 = bld('b5', 5, false, '1', '4C 9C');
    const t5 = tbl('4D', [b5]);
    expect(hasPlay('AH 5H 3C', t5, { cardId: 'AH', action: { type: 'add', buildId: 'b5', loose: ['4D'], value: 5 } })).toBe(false);
    expect(hasPlay('AH 5H 3C', t5, { cardId: 'AH', action: { type: 'add', buildId: 'b5', loose: [], value: 5 } })).toBe(false);
    expect(acts(playsFor('AH 5H 3C', t5), 'add').filter((p) => p.cardId === 'AH')).toHaveLength(0);

    // Ace (14) + loose ace (1) = a 15-group added to a 15-build, holding 2♠.
    const b15 = bld('b15', 15, false, '1', '7C 8D');
    expect(
      hasPlay('AH 2S 9C', tbl('AS', [b15]), { cardId: 'AH', action: { type: 'add', buildId: 'b15', loose: ['AS'], value: 15 } }),
    ).toBe(true);
    expect(
      hasPlay('AH 2S 9C', tbl('AS', [b15]), { cardId: 'AH', action: { type: 'add', buildId: 'b15', loose: [], value: 15 } }),
    ).toBe(false);

    // Ace (14) + loose 2 = a 16-group added to a 16-build, holding 10♦.
    const b16 = bld('b16', 16, false, '1', 'QC 4D');
    expect(
      hasPlay('AH 10D 9C', tbl('2H', [b16]), { cardId: 'AH', action: { type: 'add', buildId: 'b16', loose: ['2H'], value: 16 } }),
    ).toBe(true);
    expect(
      hasPlay('AH 10D 9C', tbl('2H', [b16]), { cardId: 'AH', action: { type: 'add', buildId: 'b16', loose: [], value: 16 } }),
    ).toBe(false);
  });

  it('allows a second group on a build that is already multiple', () => {
    const b14 = bld('b1', 14, true, '1', 'KC AC QD 2C');
    const t = tbl('KH', [b14]);
    // A played ace is its own 14-group; with a loose king it is not (14 + 13).
    expect(hasPlay('AH AD 3C', t, { cardId: 'AH', action: { type: 'add', buildId: 'b1', loose: [], value: 14 } })).toBe(true);
    expect(hasPlay('AH AD 3C', t, { cardId: 'AH', action: { type: 'add', buildId: 'b1', loose: ['KH'], value: 14 } })).toBe(false);
    // A king (13) cannot fit a 14-group at all.
    expect(
      validatePlay('0', cs('KH KS 3C'), tbl('', [b14]), { cardId: 'KH', action: { type: 'add', buildId: 'b1', loose: [], value: 14 } }),
    ).toBe(false);
  });

  it('never adds a group at a different value, and never uses a folded build', () => {
    const b11 = bld('b1', 11, true, '1', '5C 6D 7H 4S');
    const t = tbl('', [b11]);
    // A queen (12) cannot fit into an 11-group, and a multiple 11-build cannot be raised.
    expect(acts(playsFor('QS KH AS', t), 'add').filter((p) => p.cardId === 'QS')).toHaveLength(0);
    expect(
      validatePlay('0', cs('QS KH AS'), t, { cardId: 'QS', action: { type: 'add', buildId: 'b1', loose: [], value: 11 } }),
    ).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Raising single builds (rule 5.1)                                     */
/* ------------------------------------------------------------------ */

describe('raising a single build (rule 5.1; played card adds its hand value, max 16)', () => {
  it('raises a single 2-build to 16 with an ace (holding 10♦)', () => {
    const b = bld('b1', 2, false, '1', 'AC AD');
    const t = tbl('', [b]);
    const hand = 'AS 10D 5C';
    expect(hasPlay(hand, t, { cardId: 'AS', action: { type: 'add', buildId: 'b1', loose: [], value: 16 } })).toBe(true);
    expect(hasPlay(hand, t, { cardId: 'AS', action: { type: 'add', buildId: 'b1', loose: [], value: 14 } })).toBe(false);
    expect(hasPlay(hand, t, { cardId: 'AS', action: { type: 'add', buildId: 'b1', loose: [], value: 15 } })).toBe(false);
    expect(hasPlay(hand, t, { cardId: 'AS', action: { type: 'add', buildId: 'b1', loose: [], value: 17 } })).toBe(false);
    expect(keys(acts(playsFor(hand, t), 'add').filter((p) => p.cardId === 'AS'))).toEqual(['add|AS|b1|16||']);
    // Without 10♦ the 16-build cannot be reserved.
    expect(hasPlay('AS 2S 5C', t, { cardId: 'AS', action: { type: 'add', buildId: 'b1', loose: [], value: 16 } })).toBe(false);

    const after = applyPlayCore(core(hand, t), '0', {
      cardId: 'AS',
      action: { type: 'add', buildId: 'b1', loose: [], value: 16 },
    });
    expect(after.core.table.builds[0]).toMatchObject({ id: 'b1', value: 16, multiple: false, lastAddedBy: '0' });
    expect(after.core.table.builds[0].cards.map((c) => c.id)).toEqual(['AC', 'AD', 'AS']);
  });

  it('does not let an ace raise a 13-build (13 + 14 = 27 is over 16)', () => {
    const t = tbl('', [bld('b1', 13, false, '1', '10C 3D')]);
    const hand = 'AS 10D 5C';
    expect(acts(playsFor(hand, t), 'add').filter((p) => p.cardId === 'AS')).toHaveLength(0);
    for (const value of [14, 15, 16, 27]) {
      expect(validatePlay('0', cs(hand), t, { cardId: 'AS', action: { type: 'add', buildId: 'b1', loose: [], value } })).toBe(false);
    }
  });

  it('raises by the played card hand value: king 13, queen 12, jack 11, 2♠ 15, 10♦ 16', () => {
    const b2 = bld('b1', 2, false, '1', 'AC AD');
    // King raises 2 to 15 (holding 2♠).
    expect(hasPlay('KS 2S 5C', tbl('', [b2]), { cardId: 'KS', action: { type: 'add', buildId: 'b1', loose: [], value: 15 } })).toBe(true);
    expect(hasPlay('KS AS 5C', tbl('', [b2]), { cardId: 'KS', action: { type: 'add', buildId: 'b1', loose: [], value: 15 } })).toBe(false);
    // Queen raises 2 to 14 (holding an ace); jack raises 2 to 13 (holding a king).
    expect(hasPlay('QS AS 5C', tbl('', [b2]), { cardId: 'QS', action: { type: 'add', buildId: 'b1', loose: [], value: 14 } })).toBe(true);
    expect(hasPlay('QS KS 5C', tbl('', [b2]), { cardId: 'QS', action: { type: 'add', buildId: 'b1', loose: [], value: 14 } })).toBe(false);
    expect(hasPlay('JS KS 5C', tbl('', [b2]), { cardId: 'JS', action: { type: 'add', buildId: 'b1', loose: [], value: 13 } })).toBe(true);
    expect(hasPlay('JS 5C 6D', tbl('', [b2]), { cardId: 'JS', action: { type: 'add', buildId: 'b1', loose: [], value: 13 } })).toBe(false);
    // Jack raises a 3-build to 14 (holding an ace); king raises a 3-build to 16 (holding 10♦).
    const b3 = bld('b3', 3, false, '1', 'AC 2D');
    expect(hasPlay('JS AS 5C', tbl('', [b3]), { cardId: 'JS', action: { type: 'add', buildId: 'b3', loose: [], value: 14 } })).toBe(true);
    expect(hasPlay('KS 10D 5C', tbl('', [b3]), { cardId: 'KS', action: { type: 'add', buildId: 'b3', loose: [], value: 16 } })).toBe(true);
    expect(hasPlay('KS 2S 5C', tbl('', [b3]), { cardId: 'KS', action: { type: 'add', buildId: 'b3', loose: [], value: 16 } })).toBe(false);

    // Overshooting 16 is illegal: king on a 4-build (17), 2♠ on a 2-build (17), 10♦ on any build.
    const b4 = bld('b4', 4, false, '1', 'AC 3D');
    expect(acts(playsFor('KS 10D 5C', tbl('', [b4])), 'add').filter((p) => p.cardId === 'KS')).toHaveLength(0);
    expect(acts(playsFor('2S 10D 5C', tbl('', [b2])), 'add').filter((p) => p.cardId === '2S')).toHaveLength(0);
    expect(acts(playsFor('10D 5C 6H', tbl('', [b2])), 'add').filter((p) => p.cardId === '10D')).toHaveLength(0);
  });

  it('refuses to change the value of a multiple build', () => {
    const t = tbl('', [bld('b1', 13, true, '1', '10C 3D 9S 4H')]);
    expect(hasPlay('AS AH 2C', t, { cardId: 'AS', action: { type: 'add', buildId: 'b1', loose: [], value: 14 } })).toBe(false);
    expect(acts(playsFor('AS AH 2C', t), 'add')).toHaveLength(0);
  });

  it('folds loose groups equal to the new value, making the build multiple', () => {
    const b = bld('b1', 13, false, '1', '10C 3D');
    // 2♣ (value 2) raises 13 to 15, holding 2♠; loose 15-groups: K+2 and Q+3.
    const t = tbl('KH 2H QS 3H 9C', [b]);
    const hand = '2C 2S 9D';
    expect(hasPlay(hand, t, { cardId: '2C', action: { type: 'add', buildId: 'b1', loose: [], value: 15 } })).toBe(true);
    expect(hasPlay(hand, t, { cardId: '2C', action: { type: 'add', buildId: 'b1', loose: ['KH', '2H'], value: 15 } })).toBe(true);
    expect(hasPlay(hand, t, { cardId: '2C', action: { type: 'add', buildId: 'b1', loose: ['QS', '3H'], value: 15 } })).toBe(true);
    expect(
      hasPlay(hand, t, { cardId: '2C', action: { type: 'add', buildId: 'b1', loose: ['KH', '2H', 'QS', '3H'], value: 15 } }),
    ).toBe(true);
    expect(hasPlay(hand, t, { cardId: '2C', action: { type: 'add', buildId: 'b1', loose: ['9C'], value: 15 } })).toBe(false);
    expect(hasPlay(hand, t, { cardId: '2C', action: { type: 'add', buildId: 'b1', loose: ['KH'], value: 15 } })).toBe(false);
    expect(hasPlay(hand, t, { cardId: '2C', action: { type: 'add', buildId: 'b1', loose: ['KH', '9C'], value: 15 } })).toBe(false);

    const addKeys = keys(
      acts(playsFor(hand, t), 'add').filter(
        (p) => p.cardId === '2C' && p.action.type === 'add' && p.action.buildId === 'b1',
      ),
    );
    // keys() sorts card ids: 2H,KH (= K+2) and 3H,QS (= Q+3).
    expect(addKeys).toEqual(
      ['add|2C|b1|15||', 'add|2C|b1|15|2H,KH|', 'add|2C|b1|15|3H,QS|', 'add|2C|b1|15|2H,3H,KH,QS|'].sort(),
    );

    const single = applyPlayCore(core(hand, t), '0', {
      cardId: '2C',
      action: { type: 'add', buildId: 'b1', loose: [], value: 15 },
    });
    expect(single.core.table.builds[0]).toMatchObject({ value: 15, multiple: false });
    const multi = applyPlayCore(core(hand, t), '0', {
      cardId: '2C',
      action: { type: 'add', buildId: 'b1', loose: ['QS', '3H'], value: 15 },
    });
    expect(multi.core.table.builds[0]).toMatchObject({ value: 15, multiple: true });
    expect(multi.core.table.builds[0].cards.map((c) => c.id)).toEqual(['10C', '3D', '2C', 'QS', '3H']);
    expect(multi.core.table.loose.map((c) => c.id)).toEqual(['KH', '2H', '9C']);
  });

  it('folds in at most one existing single build of the new value, never a multiple build', () => {
    const b1 = bld('b1', 13, false, '1', '10C 3D');
    const b2 = bld('b2', 16, false, '1', 'QC 4D');
    const b3 = bld('b3', 16, false, '1', 'JS 5H');
    const bMulti = bld('b4', 16, true, '1', '10S 6C 9H 7D');
    const t = tbl('', [b1, b2, b3, bMulti]);
    // 3♠ (value 3) raises 13 to 16, holding 10♦.
    const hand = '3S 10D 4H';

    // Raising b1 to 16 may fold in b2 or b3 (one at a time), never bMulti and never both.
    expect(hasPlay(hand, t, { cardId: '3S', action: { type: 'add', buildId: 'b1', loose: [], value: 16 } })).toBe(true);
    expect(
      hasPlay(hand, t, { cardId: '3S', action: { type: 'add', buildId: 'b1', loose: [], foldedBuildId: 'b2', value: 16 } }),
    ).toBe(true);
    expect(
      hasPlay(hand, t, { cardId: '3S', action: { type: 'add', buildId: 'b1', loose: [], foldedBuildId: 'b3', value: 16 } }),
    ).toBe(true);
    expect(
      hasPlay(hand, t, { cardId: '3S', action: { type: 'add', buildId: 'b1', loose: [], foldedBuildId: 'b4', value: 16 } }),
    ).toBe(false);
    expect(
      hasPlay(hand, t, { cardId: '3S', action: { type: 'add', buildId: 'b1', loose: [], foldedBuildId: 'b1', value: 16 } }),
    ).toBe(false);

    const adds = acts(playsFor(hand, t), 'add').filter(
      (p) => p.cardId === '3S' && p.action.type === 'add' && p.action.buildId === 'b1',
    );
    const addKeys = keys(adds);
    expect(addKeys).toHaveLength(3);
    expect(addKeys).toEqual(['add|3S|b1|16||', 'add|3S|b1|16||b2', 'add|3S|b1|16||b3'].sort());

    const folded = applyPlayCore(core(hand, t), '0', {
      cardId: '3S',
      action: { type: 'add', buildId: 'b1', loose: [], foldedBuildId: 'b2', value: 16 },
    });
    const builds = folded.core.table.builds;
    expect(builds.map((b) => b.id)).toEqual(['b1', 'b3', 'b4']);
    expect(builds[0]).toMatchObject({ id: 'b1', value: 16, multiple: true, lastAddedBy: '0' });
    expect(builds[0].cards.map((c) => c.id)).toEqual(['10C', '3D', '3S', 'QC', '4D']);
    // The folded build's own cards are no longer a separate build.
    expect(builds.some((b) => b.id === 'b2')).toBe(false);
  });

  it('combines loose groups and one folded build in the same raise', () => {
    const b1 = bld('b1', 13, false, '1', '10C 3D');
    const b2 = bld('b2', 16, false, '1', 'QC 4D');
    // Loose K + 3 is a 16-group (13 + 3).
    const t = tbl('KS 3C', [b1, b2]);
    const hand = '3S 10D 4H';
    expect(
      hasPlay(hand, t, { cardId: '3S', action: { type: 'add', buildId: 'b1', loose: ['KS', '3C'], foldedBuildId: 'b2', value: 16 } }),
    ).toBe(true);
    const addKeys = keys(
      acts(playsFor(hand, t), 'add').filter(
        (p) => p.cardId === '3S' && p.action.type === 'add' && p.action.buildId === 'b1',
      ),
    );
    // Loose [] or [KS,3C] x fold none or b2.
    expect(addKeys).toHaveLength(4);
    expect(addKeys).toContain('add|3S|b1|16|3C,KS|b2');
  });

  it('never raises your own build and never folds one of your own builds in', () => {
    // Player 0 owns a single 13-build. Holding 2♣ (value 2) and 2♠ (value 15)
    // would raise it to 15, but you may not raise your own build.
    const own13 = tbl('', [bld('b13', 13, false, '0', '10C 3D')]);
    const hand = '2C 2S 9D';
    const ownRaise = { cardId: '2C', action: { type: 'add' as const, buildId: 'b13', loose: [], value: 15 } };
    expect(hasPlay(hand, own13, ownRaise, '0')).toBe(false);
    expect(validatePlay('0', cs(hand), own13, ownRaise)).toBe(false);
    expect(acts(playsFor(hand, own13, '0'), 'add').filter((p) => p.cardId === '2C')).toHaveLength(0);
    // The opponent may raise it, taking ownership.
    expect(hasPlay(hand, own13, ownRaise, '1')).toBe(true);

    // Adding a matching group at the same value to your own build (making it
    // multiple) stays legal: a king adds a second 13-group to a 13-build.
    const hand2 = 'KC KS 4H';
    expect(hasPlay(hand2, own13, { cardId: 'KC', action: { type: 'add', buildId: 'b13', loose: [], value: 13 } }, '0')).toBe(
      true,
    );

    // Raising an opponent's 2-build with a queen (12) to 14 may fold in a
    // single 14-build, but not one you own.
    const t: TableState = {
      loose: [],
      builds: [
        bld('b2', 2, false, '1', '2H'),
        bld('your14', 14, false, '0', 'QC 2D'),
        bld('their14', 14, false, '1', 'JD 3C'),
      ],
    };
    const raiseHand = 'QH AS 4C';
    expect(
      hasPlay(raiseHand, t, { cardId: 'QH', action: { type: 'add', buildId: 'b2', loose: [], foldedBuildId: 'their14', value: 14 } }, '0'),
    ).toBe(true);
    expect(
      hasPlay(raiseHand, t, { cardId: 'QH', action: { type: 'add', buildId: 'b2', loose: [], foldedBuildId: 'your14', value: 14 } }, '0'),
    ).toBe(false);
    expect(
      validatePlay('0', cs(raiseHand), t, {
        cardId: 'QH',
        action: { type: 'add', buildId: 'b2', loose: [], foldedBuildId: 'your14', value: 14 },
      }),
    ).toBe(false);
    const adds = acts(playsFor(raiseHand, t, '0'), 'add').filter(
      (p) => p.cardId === 'QH' && p.action.type === 'add' && p.action.buildId === 'b2',
    );
    expect(adds.some((p) => p.action.type === 'add' && p.action.foldedBuildId === 'your14')).toBe(false);
    expect(adds.some((p) => p.action.type === 'add' && p.action.foldedBuildId === 'their14')).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Obligations: reservations and trailing                               */
/* ------------------------------------------------------------------ */

describe('reservations and trailing', () => {
  it('forbids trailing while you are the last to add to a build', () => {
    const t = tbl('KD 7C', [bld('b1', 5, false, '0', '2C 3D')]);
    // Player 0 owns the 5-build, so neither card may be trailed. 5S captures the
    // build; KC may capture the loose king because the 5S stays behind as the
    // 5-build's reserved card.
    expect(hasPlay('5S KC', t, { cardId: 'KC', action: { type: 'trail' } }, '0')).toBe(false);
    expect(hasPlay('5S KC', t, { cardId: '5S', action: { type: 'trail' } }, '0')).toBe(false);
    expect(hasPlay('5S KC', t, capture('5S', '', ['b1']), '0')).toBe(true);
    expect(hasPlay('5S KC', t, capture('KC', 'KD'), '0')).toBe(true);
    expect(keys(playsFor('5S KC', t, '0'))).toEqual(['capture|5S||b1', 'capture|KC|KD|'].sort());
    expect(hasPlay('5S KC', t, { cardId: 'KC', action: { type: 'trail' } }, '1')).toBe(true);
  });

  it('allows capturing something else while owning a build, if a matching card remains', () => {
    const t = tbl('8C 4C', [bld('b1', 5, false, '0', '2C 3D')]);
    const hand = '8S 5S';
    expect(hasPlay(hand, t, capture('8S', '8C'), '0')).toBe(true);
    expect(hasPlay(hand, t, { cardId: '8S', action: { type: 'trail' } }, '0')).toBe(false);
    expect(hasPlay(hand, t, { cardId: '5S', action: { type: 'trail' } }, '0')).toBe(false);
    expect(hasPlay(hand, t, capture('5S', '', ['b1']), '0')).toBe(true);
  });

  it('requires the right capturing rank for face-valued builds: kings for 13, aces for 14', () => {
    const bK = bld('bK', 13, false, '0', '10C 3D');
    const bA = bld('bA', 14, false, '0', 'KC AC');
    const t = tbl('', [bK, bA]);
    const hand = '2S KH AH';
    // Holding both a king and an ace keeps both builds covered.
    expect(hasPlay(hand, t, capture('KH', '', ['bK']), '0')).toBe(true);
    expect(hasPlay(hand, t, capture('AH', '', ['bA']), '0')).toBe(true);
    // The 2 has no legal play at all: trailing is barred and it cannot add to either build.
    expect(acts(playsFor(hand, t, '0'), 'add').filter((p) => p.cardId === '2S')).toHaveLength(0);
    expect(playsFor(hand, t, '0').filter((p) => p.cardId === '2S')).toHaveLength(0);
    // Adding the ace to the 13-build would leave the owned 14-build without its ace.
    expect(hasPlay(hand, t, { cardId: 'AH', action: { type: 'add', buildId: 'bK', loose: [], value: 14 } }, '0')).toBe(false);
    // Without a king, the 13-build cannot be left standing either.
    expect(hasPlay('2S KH QH', t, capture('KH', '', ['bK']), '0')).toBe(false);
    // With an owned 14-build, a played ace may not spend itself only on loose
    // cards: it must take the build too, or the build is left without its ace.
    const tA = tbl('4C 10D', [bA]);
    expect(hasPlay('AS 2C 3D', tA, capture('AS', '10D 4C'), '0')).toBe(false);
    expect(hasPlay('AS 2C 3D', tA, capture('AS', '10D 4C', ['bA']), '0')).toBe(true);
  });

  it('one ace or king covers several owned builds of the same value', () => {
    const two13 = [bld('b1', 13, false, '0', '10C 3D'), bld('b2', 13, false, '0', '9S 4H')];
    const t = tbl('', two13);
    // Capturing both owned 13-builds with the single king is legal...
    expect(hasPlay('KS 2C', t, capture('KS', '', ['b1', 'b2']), '0')).toBe(true);
    // ...leaving one behind is not.
    expect(hasPlay('KS 2C', t, capture('KS', '', ['b1']), '0')).toBe(false);
    // Playing the king elsewhere (e.g., as a 13-build group on a 2) is impossible? A king
    // cannot add to a 2-build; use a trail check: trailing is barred while owning builds.
    expect(hasPlay('KS 2C', t, { cardId: '2C', action: { type: 'trail' } }, '0')).toBe(false);
  });

  it('reserves 15-builds with 2♠ and 16-builds with 10♦', () => {
    const b15 = bld('b15', 15, false, '0', '7C 8D');
    const b16 = bld('b16', 16, false, '0', 'QC 4D');
    const t = tbl('', [b15, b16]);
    const hand = '2S 10D 3H';
    // Either unique card can claim its own build while the other stays reserved.
    expect(hasPlay(hand, t, capture('2S', '', ['b15']), '0')).toBe(true);
    expect(hasPlay(hand, t, capture('10D', '', ['b16']), '0')).toBe(true);
    // Wrong values cannot touch the other build.
    expect(hasPlay(hand, t, capture('2S', '', ['b16']), '0')).toBe(false);
    expect(hasPlay(hand, t, capture('10D', '', ['b15']), '0')).toBe(false);
    // 3♥ has no legal play: trailing is barred and it cannot add to or raise either build.
    expect(playsFor(hand, t, '0').filter((p) => p.cardId === '3H')).toHaveLength(0);

    // One 10♦ claims both of two owned 16-builds only if it takes both at once.
    const two16 = tbl('', [bld('x1', 16, false, '0', '10C 6D'), bld('x2', 16, false, '0', '9S 7H')]);
    expect(hasPlay('10D 2S 3C', two16, capture('10D', '', ['x1', 'x2']), '0')).toBe(true);
    expect(hasPlay('10D 2S 3C', two16, capture('10D', '', ['x1']), '0')).toBe(false);

    // A 16-build cannot be left standing when the only 10♦ is spent on loose cards.
    const loose16 = tbl('KS 3C', [b16]);
    expect(hasPlay('10D 2S 5H', loose16, capture('10D', 'KS 3C'), '0')).toBe(false);
    expect(hasPlay('10D 2S 5H', loose16, capture('10D', 'KS 3C', ['b16']), '0')).toBe(true);
  });

  it('rejects malformed or tampered plays', () => {
    const b = bld('b1', 6, true, '1', '4C 2D 6H');
    const t = tbl('5C 3D', [b]);
    const hand = '9S KS';
    const bad: Play[] = [
      { cardId: '9X', action: { type: 'trail' } },
      { cardId: '9S', action: { type: 'capture', loose: ['5C', '5C'], builds: [] } },
      { cardId: '9S', action: { type: 'capture', loose: ['3D'], builds: ['nope'] } },
      { cardId: '9S', action: { type: 'build', loose: [], value: 9 } },
      { cardId: '9S', action: { type: 'build', loose: ['5C'], value: 1 } },
      { cardId: '9S', action: { type: 'build', loose: ['5C'], value: 15 } },
      { cardId: '9S', action: { type: 'add', buildId: 'b1', loose: [], value: 9 } },
      { cardId: '9S', action: { type: 'add', buildId: 'b1', loose: [], value: 6 } },
      { cardId: '9S', action: { type: 'add', buildId: 'b1', loose: [], value: 15 } },
      { cardId: '9S', action: { type: 'add', buildId: 'b1', loose: [], value: 5 } },
    ];
    for (const p of bad) expect(validatePlay('0', cs(hand), t, p)).toBe(false);
    // 9S cannot capture anything here (5+3=8, 5+3+? no 9-group) and 9+5+3=17 is no build.
    expect(acts(playsFor(hand, t), 'capture')).toHaveLength(0);
    expect(acts(playsFor(hand, t), 'add')).toHaveLength(0);
    for (const p of playsFor(hand, t)) expect(validatePlay('0', cs(hand), t, p)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Crowded tables: bounded option generation                            */
/* ------------------------------------------------------------------ */

describe('crowded tables (bounded option generation)', () => {
  const lowPool = (): Card[] => {
    const out: Card[] = [];
    for (let rank = 1; rank <= 5; rank++) {
      for (const suit of ['S', 'H', 'D', 'C'] as const) {
        out.push(makeCard(rank, suit));
      }
    }
    return out; // A–5, four suits each: 20 loose cards, the worst case for sums
  };

  it('matches exact enumeration on ordinary tables', () => {
    const table = tbl('3C 4D 5H 7S', [bld('b1', 9, false, '1', '5D 4S')]);
    const hand = cs('2C 7D 9H KS');
    const limited = generateLegalPlaysLimited('0', hand, table);
    expect(limited.truncated).toBe(false);
    expect(keys(limited.plays)).toEqual(keys(generateLegalPlays('0', hand, table)));
  });

  it('caps options on a crowded table, keeps them valid, and stays fast', () => {
    const table: TableState = { loose: lowPool(), builds: [] };
    const hand = cs('6S 7S 8S 10S');
    const started = performance.now();
    const result = generateLegalPlaysLimited('0', hand, table);
    const elapsed = performance.now() - started;

    expect(result.truncated).toBe(true);
    expect(elapsed).toBeLessThan(1000);
    expect(result.plays.length).toBeGreaterThan(0);
    expect(new Set(result.plays.map((p) => keys([p])[0])).size).toBe(result.plays.length);
    for (const play of result.plays) {
      expect(validatePlay('0', hand, table, play)).toBe(true);
    }
    for (const card of hand) {
      const own = result.plays.filter((p) => p.cardId === card.id);
      const count = (t: Play['action']['type']) => own.filter((p) => p.action.type === t).length;
      expect(count('capture')).toBeLessThanOrEqual(DEFAULT_PLAY_LIMITS.captures);
      expect(count('build')).toBeLessThanOrEqual(DEFAULT_PLAY_LIMITS.builds);
      expect(count('add')).toBeLessThanOrEqual(DEFAULT_PLAY_LIMITS.adds);
      expect(count('trail')).toBe(1);
    }
    const firstCapture = result.plays.find((p) => p.cardId === '10S' && p.action.type === 'capture');
    expect(firstCapture?.action.type).toBe('capture');
    if (firstCapture?.action.type === 'capture') {
      expect(firstCapture.action.loose.length).toBeGreaterThan(0);
    }
  });

  it('stays fast with builds on a crowded table, and the bot answers legally and quickly', () => {
    const all = cs(
      'AS AH AD AC 2S 2H 2D 2C 3S 3H 3D 3C 4S 4D 4C 5S 5H 5D 6S 6H 7S 8S 9S 10S',
    );
    // Loose: A–4 except 4C/4D/4H (13 cards). Builds use cards not in the pool.
    const loose = all.filter((c) => c.rank <= 4 && c.id !== '4C' && c.id !== '4D' && c.id !== '4H');
    const builds = [
      bld('b1', 10, false, '1', '6C 4C'),
      bld('b2', 10, false, '1', '6D 4D'),
      bld('b3', 9, false, '1', '5C 4H'),
    ];
    const table: TableState = { loose, builds };
    const hand = cs('5S 6H 8S 10S');

    const started = performance.now();
    const result = generateLegalPlaysLimited('0', hand, table);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.plays.length).toBeGreaterThan(0);
    for (const play of result.plays) expect(validatePlay('0', hand, table, play)).toBe(true);

    // The bot owns the three builds here (lastAddedBy '1'), so it must hold a
    // matching 9 and 10 to keep its reservations — it holds 9H and 10H.
    const botHand = cs('9H 10H 5D 7D');
    const view: BotView = {
      botId: '1',
      hand: botHand,
      table,
      captured: { '0': [], '1': [] },
      sweeps: { '0': 0, '1': 0 },
      deckCount: 20,
      opponentHandCount: 4,
    };
    const botStarted = performance.now();
    const botPlay = chooseBotPlay(view);
    expect(performance.now() - botStarted).toBeLessThan(1000);
    expect(validatePlay('1', botHand, table, botPlay)).toBe(true);
  });

  it('returns limited unions best-first and never exceeds the limit', () => {
    const cards = cs('AC 9C 2S 2D 6C 5H 5D');
    expect(cards).toHaveLength(7);
    const limited = unionCollections(cards, 10, 3);
    expect(limited).toHaveLength(3);
    expect(limited[0]).toEqual([]);
    // Best group by the ordering heuristic: ace (1) + 2♠ + 2♦ + 5♥ = 10.
    expect(limited[1].map((c) => c.id).sort()).toEqual(['2D', '2S', '5H', 'AC']);
    const full = unionCollections(cards, 10);
    expect(full.length).toBeGreaterThan(limited.length);
    for (const u of limited) {
      expect(full.some((f) => f.map((c) => c.id).sort().join() === u.map((c) => c.id).sort().join())).toBe(true);
    }
    expect(unionCollections(cards, 10, 1)).toEqual([[]]);
  });

  it('limited ace captures use real 14-groups and never offer lone table aces', () => {
    const table: TableState = { loose: cs('AS AH AD 9C 5D 8H 6C'), builds: [] };
    const hand = cs('AC 10D 4H 2S');
    const result = generateLegalPlaysLimited('0', hand, table);
    expect(result.plays.length).toBeGreaterThan(0);
    for (const play of result.plays) expect(validatePlay('0', hand, table, play)).toBe(true);
    const resultKeys = keys(result.plays);
    // A played ace takes 9+5, 8+6, or an ace + 8 + 5 (1+8+5 = 14)...
    expect(resultKeys).toContain('capture|AC|5D,9C|');
    expect(resultKeys).toContain('capture|AC|6C,8H|');
    expect(resultKeys).toContain('capture|AC|5D,8H,AS|');
    // ...but never a lone ace or two bare aces.
    expect(resultKeys).not.toContain('capture|AC|AS|');
    expect(resultKeys).not.toContain('capture|AC|AH|');
    expect(resultKeys).not.toContain('capture|AC|AD|');
    expect(resultKeys).not.toContain('capture|AC|AH,AS|');
  });
});
