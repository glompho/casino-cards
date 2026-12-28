import type { Game } from 'boardgame.io';
import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { createDeck } from './cards';
import { applyHandPlay, createInitialState, startNextHand } from './hand';
import { BOT } from './types';
import type { CassinoState, Play, PlayerId } from './types';

/**
 * boardgame.io adapter for Cassino. All rules live in the plain modules of this
 * folder; this file only wires them into phases, turns and moves.
 *
 * Phases:
 *   play      — current player makes one `play`; ends when the hand is scored.
 *   handOver  — waiting screen; `nextHand` rotates the dealer and starts a new hand.
 *
 * The match ends via the game-level `endIf` once a player has 21+ points.
 */
export const Cassino: Game<CassinoState> = {
  name: 'casino',
  minPlayers: 2,
  maxPlayers: 2,

  setup: ({ random }) => createInitialState(random.Shuffle(createDeck()), BOT),

  phases: {
    play: {
      start: true,
      turn: { minMoves: 1, maxMoves: 1, order: TurnOrder.CUSTOM_FROM('playOrder') },
      moves: {
        play: ({ G, playerID }, play: Play) => {
          try {
            return applyHandPlay(G, playerID as PlayerId, play);
          } catch {
            return INVALID_MOVE;
          }
        },
      },
      endIf: ({ G }) => G.handComplete,
      next: 'handOver',
    },

    handOver: {
      // Either seat may press "Next hand" in this local game.
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        nextHand: ({ G, random, events, ctx }) => {
          if (ctx.phase !== 'handOver') return INVALID_MOVE;
          const next = startNextHand(G, random.Shuffle(createDeck()));
          events.endPhase();
          return next;
        },
      },
      next: 'play',
    },
  },

  endIf: ({ G }) => (G.winner !== null ? { winner: G.winner } : undefined),
};
