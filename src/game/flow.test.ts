import { describe, expect, it } from 'vitest';
import { Client } from 'boardgame.io/client';
import { Cassino } from './game';
import { generateLegalPlaysLimited } from './legal';
import type { CassinoState, PlayerId, Play } from './types';
import { makeRng } from './testUtils';

function randomPlay(G: CassinoState, player: PlayerId, rng: () => number): Play {
  const plays = generateLegalPlaysLimited(player, G.hands[player], G.table).plays;
  expect(plays.length).toBeGreaterThan(0);
  return plays[Math.floor(rng() * plays.length)];
}

describe('boardgame.io flow', () => {
  it('plays complete matches to 21 with random legal moves', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const client = Client({ game: Cassino, numPlayers: 2 });
      client.start();
      const rng = makeRng(seed * 7919);
      let steps = 0;
      let handsPlayed = 0;

      while (steps < 20000) {
        const state = client.getState();
        expect(state).toBeTruthy();
        if (!state) throw new Error('client state missing');
        if (state.ctx.gameover) break;
        expect(state.ctx.phase === 'play' || state.ctx.phase === 'handOver').toBe(true);
        if (state.ctx.phase === 'handOver') {
          const before = state.G as CassinoState;
          expect(before.handComplete).toBe(true);
          client.moves.nextHand();
          handsPlayed++;
          const after = client.getState();
          expect(after).toBeTruthy();
          if (!after) throw new Error('client state missing after nextHand');
          expect(after.ctx.phase).toBe('play');
          const G2 = after.G as CassinoState;
          expect(after.ctx.currentPlayer).toBe(G2.playOrder[0]);
          expect(G2.handNumber).toBe(before.handNumber + 1);
          expect(G2.handComplete).toBe(false);
        } else {
          const G = state.G as CassinoState;
          const player = state.ctx.currentPlayer as PlayerId;
          const play = randomPlay(G, player, rng);
          client.moves.play(play);
        }
        steps++;
      }

      const final = client.getState();
      expect(final).toBeTruthy();
      if (!final) throw new Error('client state missing after match');
      expect(final.ctx.gameover, `seed ${seed} did not finish`).toBeTruthy();
      const G = final.G as CassinoState;
      const winner = G.winner;
      expect(winner).not.toBeNull();
      if (!winner) throw new Error(`seed ${seed} finished without a winner`);
      expect(G.matchScore[winner]).toBeGreaterThanOrEqual(21);
      expect(G.matchScore['0'] === G.matchScore['1']).toBe(false);
      expect(G.handHistory.length).toBe(handsPlayed + 1);
      expect(G.handHistory[G.handHistory.length - 1].winner).toBe(G.winner);
      client.stop();
    }
  });
});
