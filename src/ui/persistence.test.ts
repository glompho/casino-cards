import { describe, expect, it } from 'vitest';
import { Client } from 'boardgame.io/client';
import { createDeck } from '../game/cards';
import { Cassino } from '../game/game';
import { createInitialState } from '../game/hand';
import { generateLegalPlaysLimited } from '../game/legal';
import type { CassinoState } from '../game/types';
import {
  SAVE_KEY,
  clearSavedMatch,
  loadSavedMatch,
  restoreSavedMatch,
  saveMatch,
  type StorageLike,
} from './persistence';
import type { GameState } from './useGame';

function memoryStorage(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  const storage: StorageLike = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
  return { storage, map };
}

function fakeState(): GameState {
  const G = createInitialState(createDeck(), '1');
  return {
    G,
    ctx: { phase: 'play', currentPlayer: '0' },
    plugins: {},
    _stateID: 5,
    _undo: [],
    _redo: [],
    log: [],
    isActive: true,
    isConnected: true,
  } as unknown as GameState;
}

describe('match persistence', () => {
  it('round-trips the match without saving transient client fields', () => {
    const { storage, map } = memoryStorage();
    const state = fakeState();
    expect(saveMatch(state, storage)).toBe(true);

    const raw = JSON.parse(map.get(SAVE_KEY) ?? '{}') as {
      version: number;
      savedAt: number;
      state: Record<string, unknown>;
    };
    expect(raw.version).toBe(2);
    expect(typeof raw.savedAt).toBe('number');
    expect(Object.keys(raw.state).sort()).toEqual(['G', '_redo', '_stateID', '_undo', 'ctx', 'plugins']);

    expect(loadSavedMatch(storage)).toEqual({
      G: state.G,
      ctx: state.ctx,
      plugins: state.plugins,
      _stateID: 5,
      _undo: [],
      _redo: [],
    });
  });

  it('discards corrupt, stale or incomplete saves and cleans them up', () => {
    const badSaves = [
      '{not json',
      JSON.stringify({ version: 99, state: {} }),
      JSON.stringify({ version: 1, state: { G: {}, ctx: {}, plugins: {}, _stateID: 1 } }),
      JSON.stringify({ version: 2, state: { G: {}, ctx: {}, plugins: {}, _stateID: 1 } }),
    ];
    for (const raw of badSaves) {
      const { storage, map } = memoryStorage({ [SAVE_KEY]: raw });
      expect(loadSavedMatch(storage)).toBeNull();
      expect(map.has(SAVE_KEY)).toBe(false);
    }
  });

  it('carries on safely when storage is missing or a write fails', () => {
    expect(loadSavedMatch(null)).toBeNull();
    expect(saveMatch(fakeState(), null)).toBe(false);

    const map = new Map<string, string>([[SAVE_KEY, 'older snapshot']]);
    const failing: StorageLike = {
      getItem: (key) => map.get(key) ?? null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
      removeItem: (key) => {
        map.delete(key);
      },
    };
    expect(saveMatch(fakeState(), failing)).toBe(false);
    // A failed write clears the stale snapshot so a reload cannot resurrect it.
    expect(map.has(SAVE_KEY)).toBe(false);
  });

  it('clears the saved match for a new game', () => {
    const { storage, map } = memoryStorage();
    expect(saveMatch(fakeState(), storage)).toBe(true);
    clearSavedMatch(storage);
    expect(map.has(SAVE_KEY)).toBe(false);
    expect(loadSavedMatch(storage)).toBeNull();
  });

  it('restores a saved match into a real boardgame.io client and keeps playing', () => {
    const first = Client({ game: Cassino, numPlayers: 2 });
    first.start();
    const initial = first.getState();
    expect(initial).toBeTruthy();
    if (!initial) throw new Error('missing initial client state');
    const initialG = initial.G as CassinoState;
    const opening = generateLegalPlaysLimited('0', initialG.hands['0'], initialG.table).plays[0];
    first.moves.play(opening);
    const played = first.getState();
    expect(played).toBeTruthy();
    if (!played) throw new Error('missing played client state');
    const playedG = played.G as CassinoState;

    const { storage } = memoryStorage();
    expect(saveMatch(played, storage)).toBe(true);
    first.stop();

    const saved = loadSavedMatch(storage);
    expect(saved).not.toBeNull();
    if (!saved) throw new Error('saved match missing');

    const restored = Client({ game: Cassino, numPlayers: 2 });
    restoreSavedMatch(restored, saved);
    restored.start();
    const after = restored.getState();
    expect(after).toBeTruthy();
    if (!after) throw new Error('missing restored client state');
    expect(after._stateID).toBe(played._stateID);
    expect((after.G as CassinoState).lastAction?.text).toBe(playedG.lastAction?.text);

    // The match continues from the restored table with the next seat's move.
    const current = after.ctx.currentPlayer as '0' | '1';
    const restoredG = after.G as CassinoState;
    const reply = generateLegalPlaysLimited(current, restoredG.hands[current], restoredG.table).plays[0];
    restored.moves.play(reply);
    const next = restored.getState();
    expect(next).toBeTruthy();
    if (!next) throw new Error('missing client state after restored move');
    expect(next._stateID).toBe(after._stateID + 1);
    expect((next.G as CassinoState).lastAction?.text).toBeTruthy();
    restored.stop();
  });

  it('restores a completed hand and can deal the next one', () => {
    const first = Client({ game: Cassino, numPlayers: 2 });
    first.start();
    let guard = 0;
    while (first.getState()?.ctx.phase === 'play' && guard < 500) {
      guard++;
      const s = first.getState();
      if (!s) break;
      const player = s.ctx.currentPlayer as '0' | '1';
      const G = s.G as CassinoState;
      const play = generateLegalPlaysLimited(player, G.hands[player], G.table).plays[0];
      first.moves.play(play);
    }
    const ended = first.getState();
    expect(ended?.ctx.phase).toBe('handOver');
    if (!ended) throw new Error('hand did not finish');
    expect((ended.G as CassinoState).handComplete).toBe(true);

    const { storage } = memoryStorage();
    expect(saveMatch(ended, storage)).toBe(true);
    first.stop();

    const saved = loadSavedMatch(storage);
    expect(saved).not.toBeNull();
    if (!saved) throw new Error('saved match missing');
    const restored = Client({ game: Cassino, numPlayers: 2 });
    restoreSavedMatch(restored, saved);
    restored.start();
    expect(restored.getState()?.ctx.phase).toBe('handOver');

    restored.moves.nextHand();
    const nextHand = restored.getState();
    expect(nextHand).toBeTruthy();
    if (!nextHand) throw new Error('missing state after nextHand');
    expect(nextHand.ctx.phase).toBe('play');
    const nextG = nextHand.G as CassinoState;
    expect(nextG.handNumber).toBe(2);
    expect(nextG.handComplete).toBe(false);
    restored.stop();
  });
});
