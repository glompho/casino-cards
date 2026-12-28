import { describe, expect, it } from 'vitest';
import { describePlay, describePlayOption } from './labels';
import type { Play } from './types';
import { bld, cs, tbl } from './testUtils';

/* ------------------------------------------------------------------ */
/* Play labels                                                          */
/* ------------------------------------------------------------------ */

describe('play labels', () => {
  it('describes builds and captures for the chooser and the log', () => {
    const table = tbl('3C 4D 5H 7S');
    const build = describePlayOption(
      { cardId: '2C', action: { type: 'build', loose: ['3C', '4D', '5H', '7S'], value: 7 } },
      cs('2C 7D'),
      table,
    );
    expect(build.verb).toBe('Build 7 (multiple)');
    expect(build.detail).toBe('with 3♣, 4♦, 5♥ and 7♠');
    expect(build.isSweep).toBe(false);

    // Capture counts exclude the played card: this takes 7♦ + 2♠ from the table.
    const t2 = tbl('7D 2S');
    const play: Play = { cardId: '9C', action: { type: 'capture', loose: ['7D', '2S'], builds: [] } };
    const cap = describePlayOption(play, cs('9C AC'), t2);
    expect(cap.verb).toBe('Capture 2 cards');
    expect(cap.detail).toBe('7♦ + 2♠');
    expect(cap.note).toBe('sweep +1');
    expect(cap.isSweep).toBe(true);
    expect(describePlay(play, cs('9C AC'), t2, 'You')).toBe('You capture 2 cards with 9♣: 7♦ + 2♠ — a sweep!');
    expect(describePlay(play, cs('9C AC'), t2, 'Bot')).toBe('Bot captures 2 cards with 9♣: 7♦ + 2♠ — a sweep!');

    // A single table card reads "Capture 1 card" (here the loose 9♦).
    const one = describePlayOption(
      { cardId: '9C', action: { type: 'capture', loose: ['9D'], builds: [] } },
      cs('9C AC'),
      tbl('2S 9D'),
    );
    expect(one.verb).toBe('Capture 1 card');
    expect(one.isSweep).toBe(false);

    // Build cards count toward the table total; the played 9♣ still does not.
    const tB = tbl('7D 2S', [bld('b9', 9, false, '1', '5C 4H')]);
    const playB: Play = { cardId: '9C', action: { type: 'capture', loose: ['7D', '2S'], builds: ['b9'] } };
    const capB = describePlayOption(playB, cs('9C AC'), tB);
    expect(capB.verb).toBe('Capture 4 cards'); // 2 loose + 2 cards in the build
    expect(capB.isSweep).toBe(true);
    expect(describePlay(playB, cs('9C AC'), tB, 'You')).toBe(
      'You capture 4 cards with 9♣: 7♦ + 2♠ + the 9-build (5♣ + 4♥) — a sweep!',
    );
  });

  it('describes raising, folding and matching-value adds', () => {
    const b1 = bld('b1', 7, false, '1', '3C 4H');
    const b2 = bld('b2', 9, false, '1', '5D 4S');
    const table = tbl('', [b1, b2]);
    const raiseFold: Play = {
      cardId: '2S',
      action: { type: 'add', buildId: 'b1', loose: [], foldedBuildId: 'b2', value: 9 },
    };
    const opt = describePlayOption(raiseFold, cs('2S 9H'), table);
    expect(opt.verb).toBe('Raise 7-build → 9 (multiple)');
    expect(opt.detail).toBe('fold in the 9-build (5♦ + 4♠)');
    expect(describePlay(raiseFold, cs('2S 9H'), table, 'Bot')).toBe(
      'Bot raises the 7-build to 9 with 2♠, folding in the 9-build (5♦ + 4♠).',
    );

    const t2 = tbl('3C', [bld('b9', 9, false, '1', '5C 4H')]);
    const addSame: Play = { cardId: '6H', action: { type: 'add', buildId: 'b9', loose: ['3C'], value: 9 } };
    expect(describePlayOption(addSame, cs('6H 9S'), t2).verb).toBe('Add to the 9-build → makes it multiple');
    expect(describePlay(addSame, cs('6H 9S'), t2, 'You')).toBe(
      'You add 6♥ with 3♣ to the single 9-build, making it multiple.',
    );
  });

  it('uses hand values for the played card in build labels (ace 14, 2♠ 15, 10♦ 16)', () => {
    // Played ace (14) + loose ace (1) = single 15-build.
    const t1 = tbl('AC');
    const single: Play = { cardId: 'AS', action: { type: 'build', loose: ['AC'], value: 15 } };
    expect(describePlayOption(single, cs('AS 2S'), t1).verb).toBe('Build 15 (single)');
    expect(describePlay(single, cs('AS 2S'), t1, 'You')).toBe('You build 15 (single) with A♠ + A♣.');

    // Played 2♠ (15) + loose ace (1) plus a loose 16-group = multiple 16-build.
    const t2 = tbl('AC QD 4C');
    const multi: Play = { cardId: '2S', action: { type: 'build', loose: ['AC', 'QD', '4C'], value: 16 } };
    expect(describePlayOption(multi, cs('2S 10D'), t2).verb).toBe('Build 16 (multiple)');
    expect(describePlayOption(multi, cs('2S 10D'), t2).detail).toBe('with A♣, Q♦ and 4♣');
  });
});
