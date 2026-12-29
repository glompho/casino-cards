import { describe, expect, it } from 'vitest';
import { bld, cs, tbl } from '../game/testUtils';
import { matchingManualPlays, manualActionError } from './manualPlays';

describe('manual mode plays', () => {
  it('validates a take only when the chosen loose cards add up', () => {
    const hand = cs('7H 4C');
    const table = tbl('5C 2H 3D 9S');
    expect(matchingManualPlays('0', hand, table, '7H', 'take', ['5C', '2H'], [])).toHaveLength(1);
    expect(matchingManualPlays('0', hand, table, '7H', 'take', ['5C', '3D'], [])).toEqual([]);
    expect(matchingManualPlays('0', hand, table, '7H', 'take', [], [])).toEqual([]);
  });

  it('takes matching builds together with loose groups', () => {
    const hand = cs('8H 4C');
    const table = tbl('5C 3D 7S', [bld('b1', 8, false, '1', '6C 2H')]);
    const plays = matchingManualPlays('0', hand, table, '8H', 'take', ['5C', '3D'], ['b1']);
    expect(plays).toHaveLength(1);
    expect(plays[0].action).toMatchObject({ type: 'capture', loose: ['5C', '3D'], builds: ['b1'] });
  });

  it('infers a new build and offers every legal held value', () => {
    const hand = cs('5H 6C 8D');
    const table = tbl('3C 9S');
    const plays = matchingManualPlays('0', hand, table, '5H', 'build', ['3C'], []);
    expect(plays.map((p) => (p.action.type === 'build' ? p.action.value : null))).toEqual([8]);
    // 5 + 3 can also be a single 8-build when 8 is held; no 9-build is held.
    expect(matchingManualPlays('0', hand, table, '5H', 'build', ['3C'], []).every((p) => p.action.type === 'build')).toBe(true);
  });

  it('offers both add and raise when a matching card is played on a build', () => {
    const hand = cs('5H 5C 10C');
    const table = tbl('', [bld('b1', 5, false, '1', '2C 3D')]);
    const plays = matchingManualPlays('0', hand, table, '5H', 'build', [], ['b1']);
    expect(plays).toHaveLength(2);
    expect(plays.some((p) => p.action.type === 'add' && p.action.value === 5)).toBe(true);
    expect(plays.some((p) => p.action.type === 'add' && p.action.value === 10)).toBe(true);
  });

  it('folds one build into a raise of the other', () => {
    const hand = cs('3H 8C 12C');
    const table = tbl('', [
      bld('b1', 5, false, '1', '2C 3D'),
      bld('b2', 8, false, '1', '4C 4D'),
    ]);
    const plays = matchingManualPlays('0', hand, table, '3H', 'build', [], ['b1', 'b2']);
    expect(plays).toHaveLength(1);
    expect(plays[0].action).toMatchObject({ type: 'add', buildId: 'b1', foldedBuildId: 'b2', value: 8 });
  });

  it('rejects a trail while the player owns a build', () => {
    const hand = cs('7H 4C');
    const table = tbl('5C', [bld('b1', 7, false, '0', '3C 4D')]);
    expect(matchingManualPlays('0', hand, table, '7H', 'trail', [], [])).toEqual([]);
    expect(manualActionError('0', table, 'trail', [], [])).toMatch(/can't trail/);
  });
});
