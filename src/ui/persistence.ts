import type { CassinoState } from '../game/types';
import type { GameClient, GameState } from './useGame';

/**
 * Local auto-save of the current match. Bump SAVE_VERSION whenever the save
 * format or the persisted game-state shape changes incompatibly; older saves
 * are then discarded instead of restored. The key is versioned as well so an
 * old blob never clashes with a future format.
 */
export const SAVE_KEY = 'casino-cards:match:v2';
const SAVE_VERSION = 2;

export interface SavedMatchState {
  G: CassinoState;
  ctx: GameState['ctx'];
  plugins: GameState['plugins'];
  _stateID: number;
  /** Undo history is intentionally not persisted; moves rebuild it from here. */
  _undo: [];
  _redo: [];
}

interface SavedMatchFile {
  version: number;
  savedAt: number;
  state: SavedMatchState;
}

/** The small part of the Web Storage API the save/load helpers need. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** localStorage when available; private browsing or blocked storage returns null. */
export function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function hasPlayerArrays(record: unknown): boolean {
  return isRecord(record) && Array.isArray(record['0']) && Array.isArray(record['1']);
}

function hasPlayerNumbers(record: unknown): boolean {
  return isRecord(record) && typeof record['0'] === 'number' && typeof record['1'] === 'number';
}

function isHandArchive(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.handNumber === 'number' &&
    typeof value.dealer === 'string' &&
    Array.isArray(value.deck) &&
    hasPlayerNumbers(value.startingMatchScore) &&
    Array.isArray(value.moves) &&
    (value.summary === null || isRecord(value.summary))
  );
}

function isRestorableState(value: unknown): value is SavedMatchState {
  if (!isRecord(value) || !isRecord(value.G) || !isRecord(value.ctx) || !isRecord(value.plugins)) {
    return false;
  }
  if (typeof value._stateID !== 'number') return false;
  const G = value.G;
  return (
    Array.isArray(G.deck) &&
    Array.isArray(G.handHistory) &&
    Array.isArray(G.handArchive) &&
    G.handArchive.every(isHandArchive) &&
    Array.isArray(G.playOrder) &&
    typeof G.handNumber === 'number' &&
    typeof G.handComplete === 'boolean' &&
    hasPlayerArrays(G.hands) &&
    hasPlayerArrays(G.captured) &&
    hasPlayerNumbers(G.sweeps) &&
    hasPlayerNumbers(G.matchScore) &&
    isRecord(G.table) &&
    Array.isArray(G.table.loose) &&
    Array.isArray(G.table.builds)
  );
}

/**
 * Persist the current match. Returns false when storage is unavailable or the
 * write fails (for example a full or blocked localStorage); the game carries on
 * either way. A failed write also clears any older snapshot so a reload cannot
 * resurrect a stale match.
 */
export function saveMatch(state: GameState, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  const file: SavedMatchFile = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    state: {
      G: state.G,
      ctx: state.ctx,
      plugins: state.plugins,
      _stateID: state._stateID,
      _undo: [],
      _redo: [],
    },
  };
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(file));
    return true;
  } catch {
    try {
      storage.removeItem(SAVE_KEY);
    } catch {
      // Storage is unavailable; there is nothing more to clean up.
    }
    return false;
  }
}

/** Load the auto-saved match, discarding corrupt, stale or incomplete saves. */
export function loadSavedMatch(storage: StorageLike | null = defaultStorage()): SavedMatchState | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && parsed.version === SAVE_VERSION && isRestorableState(parsed.state)) {
      return { ...parsed.state, _undo: [], _redo: [] };
    }
  } catch {
    // Malformed JSON falls through to cleanup below.
  }
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // Ignore cleanup failures.
  }
  return null;
}

/** Remove the saved match (used by "New game"). */
export function clearSavedMatch(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

/**
 * Load a saved snapshot into a fresh local client's store. This dispatches the
 * same internal SYNC action that boardgame.io's debug Save/Restore uses; the
 * reducer swaps in the saved state, so later moves continue from it. `_undo` and
 * `_redo` are reset by the caller's snapshot.
 */
export function restoreSavedMatch(client: GameClient, saved: SavedMatchState): void {
  client.store.dispatch({
    type: 'SYNC',
    state: saved,
    initialState: client.getInitialState(),
    log: [],
    clientOnly: true,
  });
}
