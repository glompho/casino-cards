import { describe, expect, it } from 'vitest';
import { createDeck } from './cards';
import { applyHandPlay, createInitialState, startNextHand } from './hand';
import { replayHand, reviewDetail } from './history';
import { generateLegalPlaysLimited } from './legal';
import { bld, cs, makeRng, shuffledDeck, tbl } from './testUtils';
import { BOT } from './types';
import type { CassinoState, PlayerId, Play, TableState } from './types';

function toMove(G: CassinoState): PlayerId {
  const a = G.hands['0'].length;
  const b = G.hands['1'].length;
  if (a === b) return G.playOrder[0];
  return a > b ? '0' : '1';
}

function playHandOut(G: CassinoState, rng: () => number): { state: CassinoState; snapshots: CassinoState[] } {
  let state = G;
  const snapshots: CassinoState[] = [];
  let guard = 0;
  while (!state.handComplete && guard < 500) {
    guard++;
    const player = toMove(state);
    const plays = generateLegalPlaysLimited(player, state.hands[player], state.table).plays;
    const play = plays[Math.floor(rng() * plays.length)];
    state = applyHandPlay(state, player, play);
    snapshots.push(state);
  }
  expect(state.handComplete).toBe(true);
  return { state, snapshots };
}

function expectFrameMatchesLive(frame: ReturnType<typeof replayHand>[number], live: CassinoState): void {
  const after = frame.after;
  expect(after.handNumber).toBe(live.handNumber);
  expect(after.hands).toEqual(live.hands);
  expect(after.table).toEqual(live.table);
  expect(after.captured).toEqual(live.captured);
  expect(after.sweeps).toEqual(live.sweeps);
  expect(after.matchScore).toEqual(live.matchScore);
  expect(after.lastAction).toEqual(live.lastAction);
  expect(after.lastHand).toEqual(live.lastHand);
  expect(after.handComplete).toBe(live.handComplete);
  expect(after.winner).toBe(live.winner);
  expect(after.notice).toBe(live.notice);
}

describe('hand archive and replay', () => {
  it('archives the deal, records every move across hands and attaches the summary', () => {
    const rng = makeRng(4242);
    const deck1 = shuffledDeck(rng);
    const G0 = createInitialState(deck1, BOT);
    expect(G0.handArchive).toHaveLength(1);
    expect(G0.handArchive[0].handNumber).toBe(1);
    expect(G0.handArchive[0].dealer).toBe(BOT);
    expect(G0.handArchive[0].moves).toEqual([]);
    expect(G0.handArchive[0].summary).toBeNull();
    expect(G0.handArchive[0].deck.map((c) => c.id)).toEqual(deck1.map((c) => c.id));

    const { state: G1, snapshots } = playHandOut(G0, rng);
    const archive1 = G1.handArchive[0];
    expect(archive1.summary).toEqual(G1.lastHand);
    expect(archive1.moves).toHaveLength(snapshots.length);
    expect(archive1.moves.map((m) => m.moveNumber)).toEqual(snapshots.map((_, i) => i + 1));
    expect(archive1.moves[0].handNumber).toBe(1);
    expect(archive1.moves[0].text).toBe(snapshots[0].lastAction?.text);
    expect(archive1.moves.at(-1)?.swept).toBe(snapshots.at(-1)?.lastAction?.swept);

    const frames1 = replayHand(archive1);
    expect(frames1).toHaveLength(snapshots.length);
    frames1.forEach((frame, i) => {
      expect(frame.move).toEqual(archive1.moves[i]);
      expectFrameMatchesLive(frame, snapshots[i]);
    });
    expect(frames1.at(-1)?.after.lastHand).toEqual(G1.lastHand);

    const deck2 = shuffledDeck(rng);
    const G2Start = startNextHand(G1, deck2);
    expect(G2Start.handArchive).toHaveLength(2);
    expect(G2Start.handArchive[0]).toEqual(archive1);
    expect(G2Start.handArchive[1]).toMatchObject({
      handNumber: 2,
      dealer: '0',
      moves: [],
      summary: null,
      startingMatchScore: G1.matchScore,
    });
    expect(G2Start.handArchive[1].deck.map((c) => c.id)).toEqual(deck2.map((c) => c.id));

    const { state: G2, snapshots: snapshots2 } = playHandOut(G2Start, rng);
    const archive2 = G2.handArchive[1];
    expect(archive2.summary).toEqual(G2.lastHand);
    expect(archive2.moves.every((m) => m.handNumber === 2)).toBe(true);
    const frames2 = replayHand(archive2);
    expect(frames2).toHaveLength(snapshots2.length);
    frames2.forEach((frame, i) => {
      expectFrameMatchesLive(frame, snapshots2[i]);
    });
    expect(frames2.at(-1)?.after.lastHand).toEqual(G2.lastHand);
  });

  it('does not mutate the archive while replaying', () => {
    const rng = makeRng(99);
    const { state } = playHandOut(createInitialState(shuffledDeck(rng), BOT), rng);
    const archive = state.handArchive[0];
    const before = JSON.stringify(archive);
    const frames = replayHand(archive);
    expect(frames.length).toBe(archive.moves.length);
    expect(JSON.stringify(archive)).toBe(before);
  });
});

function stateWith(hand: string, table: TableState): CassinoState {
  const base = createInitialState(createDeck(), BOT);
  return {
    ...base,
    hands: { '0': cs(hand), '1': cs('2C 3C 4C 5C') },
    table,
  };
}

function frameFor(G: CassinoState, player: PlayerId, play: Play) {
  const after = applyHandPlay(G, player, play);
  const move = after.handArchive[after.handArchive.length - 1].moves.at(-1);
  if (!move) throw new Error('move was not archived');
  return { move, before: G, after };
}

describe('review details', () => {
  it('describes a sweep capture, a build, an add and a trail', () => {
    const captureState = stateWith('7D 2C 3C 8H', tbl('5C 2H'));
    const capture = frameFor(captureState, '0', {
      cardId: '7D',
      action: { type: 'capture', loose: ['5C', '2H'], builds: [] },
    });
    expect(reviewDetail(capture)).toEqual({
      label: 'To your pile',
      cards: ['7D', '5C', '2H'],
      destination: 'pile',
      highlightedLoose: [],
      highlightedBuilds: [],
      sweep: true,
    });

    const buildState = stateWith('3C 7S 8H 9D', tbl('4H 6C'));
    const build = frameFor(buildState, '0', {
      cardId: '3C',
      action: { type: 'build', loose: ['4H'], value: 7 },
    });
    expect(reviewDetail(build)).toEqual({
      label: 'Into the 7-build',
      cards: ['3C', '4H'],
      destination: 'build',
      highlightedLoose: [],
      highlightedBuilds: ['b1'],
      sweep: false,
    });

    const addState = stateWith('7C 7D 2C 3C', tbl('', [bld('b1', 7, false, '0', '3D 4C')]));
    const add = frameFor(addState, '0', {
      cardId: '7C',
      action: { type: 'add', buildId: 'b1', loose: [], value: 7 },
    });
    expect(reviewDetail(add)).toEqual({
      label: 'Added to the 7-build',
      cards: ['7C'],
      destination: 'build',
      highlightedLoose: [],
      highlightedBuilds: ['b1'],
      sweep: false,
    });

    const raiseState = stateWith('5C QS 6H 7D', tbl('', [bld('b1', 7, false, '1', '3D 4C')]));
    const raise = frameFor(raiseState, '0', {
      cardId: '5C',
      action: { type: 'add', buildId: 'b1', loose: [], value: 12 },
    });
    expect(reviewDetail(raise)).toEqual({
      label: 'Raised to the 12-build',
      cards: ['5C'],
      destination: 'build',
      highlightedLoose: [],
      highlightedBuilds: ['b1'],
      sweep: false,
    });

    const trailState = stateWith('9D 2C 3C 8H', tbl('5C'));
    const trail = frameFor(trailState, '0', { cardId: '9D', action: { type: 'trail' } });
    expect(reviewDetail(trail)).toEqual({
      label: 'Trailed to the table',
      cards: ['9D'],
      destination: 'loose',
      highlightedLoose: ['9D'],
      highlightedBuilds: [],
      sweep: false,
    });
  });
});
