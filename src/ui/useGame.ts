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
  /** True when this session was hydrated from the auto-saved match. */
  restored: boolean;
}

/**
 * Create a fresh local client, optionally loading a saved snapshot into its
 * store via boardgame.io's SYNC action (see restoreSavedMatch).
 */
function createSession(saved: SavedMatchState | null = loadSavedMatch()): GameSession {
  let client = createClient();
  if (!saved) return { client, restored: false };
  try {
    restoreSavedMatch(client, saved);
  } catch (err) {
    console.error('Failed to restore saved match', err);
    clearSavedMatch();
    client = createClient();
    return { client, restored: false };
  }
  return { client, restored: true };
}

export interface UseGame {
  client: GameClient;
  state: GameState | null;
  /** True right after a reload when the match was restored from local storage. */
  restored: boolean;
  /** Abandon the current match and start a fresh one. */
  newGame: () => void;
}

export function useGame(): UseGame {
  const [session, setSession] = useState<GameSession>(createSession);
  const { client, restored } = session;
  const [state, setState] = useState<GameState | null>(() => client.getState());

  useEffect(() => {
    let active = true;
    const unsubscribe = client.subscribe((next) => {
      if (!active) return;
      setState(next);
      // Auto-save after every update, including the initial deal.
      if (next) saveMatch(next);
    });
    client.start();
    return () => {
      active = false;
      unsubscribe();
      client.stop();
    };
  }, [client]);

  const newGame = useCallback(() => {
    clearSavedMatch();
    const next = createSession(null);
    setSession(next);
    setState(next.client.getState());
  }, []);

  return { client, state, newGame, restored };
}

export type { CassinoState };
