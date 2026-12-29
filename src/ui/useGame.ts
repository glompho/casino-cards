import { useCallback, useEffect, useState } from 'react';
import { Client } from 'boardgame.io/client';
import { Cassino } from '../game/game';
import type { CassinoState } from '../game/types';
import {
  clearSavedMatch,
  loadSavedMatch,
  restoreSavedMatch,
  saveMatch,
  type SavedMatchState,
} from './persistence';

/**
 * Local, single-player boardgame.io client. With no `playerID` set, moves are
 * attributed to whoever's turn it is (human seat 0 or bot seat 1).
 */
export type GameClient = ReturnType<typeof createClient>;
export type GameState = NonNullable<ReturnType<GameClient['getState']>>;

function createClient() {
  return Client({ game: Cassino, numPlayers: 2, debug: false });
}

interface GameSession {
  client: GameClient;
}

function createFreshSession(): GameSession {
  return { client: createClient() };
}

/**
 * Create a local client and load a saved snapshot into its store via
 * boardgame.io's SYNC action (see restoreSavedMatch). Returns null if the
 * snapshot cannot be restored, cleaning up the bad save.
 */
function restoreSession(saved: SavedMatchState): GameSession | null {
  const client = createClient();
  try {
    restoreSavedMatch(client, saved);
  } catch (err) {
    console.error('Failed to restore saved match', err);
    clearSavedMatch();
    return null;
  }
  return { client };
}

export interface UseGame {
  client: GameClient | null;
  state: GameState | null;
  /** True right after loading a saved match from local storage. */
  restored: boolean;
  /** True when a saved match exists or a game session is already in memory. */
  canContinue: boolean;
  /** True when there is a match that Abandon can discard. */
  canAbandon: boolean;
  /** Discard the current match and start a fresh one. */
  newGame: () => void;
  /** Resume the in-memory match or load the saved one. Returns false when none exists. */
  continueGame: () => boolean;
  /** Clear the saved match and drop the current session. */
  abandonGame: () => void;
  /** Clear the one-shot restored indicator after returning to the menu. */
  markRestoredSeen: () => void;
}

export function useGame(): UseGame {
  const [session, setSession] = useState<GameSession | null>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [restored, setRestored] = useState(false);
  const [savedAvailable, setSavedAvailable] = useState<boolean>(() => loadSavedMatch() !== null);

  const client = session?.client ?? null;

  useEffect(() => {
    if (!session) {
      setState(null);
      return;
    }
    const { client } = session;
    let active = true;
    const unsubscribe = client.subscribe((next) => {
      if (!active) return;
      setState(next);
      // Auto-save after every update, including the initial deal.
      if (next) {
        saveMatch(next);
        setSavedAvailable(true);
      }
    });
    client.start();
    setState(client.getState());
    return () => {
      active = false;
      unsubscribe();
      client.stop();
    };
  }, [session]);

  const newGame = useCallback(() => {
    clearSavedMatch();
    setSavedAvailable(false);
    setRestored(false);
    const next = createFreshSession();
    setSession(next);
    setState(next.client.getState());
  }, []);

  const continueGame = useCallback(() => {
    if (session) return true;
    const saved = loadSavedMatch();
    if (!saved) {
      setSavedAvailable(false);
      return false;
    }
    const next = restoreSession(saved);
    if (!next) {
      setSavedAvailable(false);
      return false;
    }
    setSession(next);
    setState(next.client.getState());
    setRestored(true);
    return true;
  }, [session]);

  const abandonGame = useCallback(() => {
    clearSavedMatch();
    setSavedAvailable(false);
    setRestored(false);
    setSession(null);
    setState(null);
  }, []);

  const markRestoredSeen = useCallback(() => setRestored(false), []);

  return {
    client,
    state,
    restored,
    canContinue: session !== null || savedAvailable,
    canAbandon: session !== null || savedAvailable,
    newGame,
    continueGame,
    abandonGame,
    markRestoredSeen,
  };
}

export type { CassinoState };