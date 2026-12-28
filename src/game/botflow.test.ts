import { describe, expect, it } from 'vitest';
import { buildBotView, chooseBotPlay } from './bot';
import { createDeck } from './cards';
import { createInitialState, applyHandPlay, startNextHand } from './hand';
import { generateLegalPlaysLimited } from './legal';
import { makeRng, shuffledDeck } from './testUtils';
import { BOT, otherPlayer } from './types';
import type { CassinoState, PlayerId } from './types';

/** Whose turn it is inside a hand, from the deal pattern (hands are 4 each at a deal start). */
function toMove(G: CassinoState): PlayerId {
  const a = G.hands['0'].length;
  const b = G.hands['1'].length;
  if (a === b) return G.playOrder[0];
  return a > b ? '0' : '1';
}

type Strategy = 'random' | 'bot';

interface MatchResult {
  winner: PlayerId;
  hands: number;
  steps: number;
  totals: Record<PlayerId, number>;
}

function playMatch(seed: number, strategies: Record<PlayerId, Strategy>): MatchResult {
  const rng = makeRng(seed);
  let G = createInitialState(shuffledDeck(rng), BOT);
  let steps = 0;
  let hands = 1;
  while (G.winner === null) {
    if (steps > 20000) throw new Error('Match did not finish');
    if (G.handComplete) {
      G = startNextHand(G, shuffledDeck(rng));
      hands++;
      continue;
    }
    const player = toMove(G);
    const play =
      strategies[player] === 'bot'
        ? chooseBotPlay(buildBotView(G, player))
        : (() => {
            const plays = generateLegalPlaysLimited(player, G.hands[player], G.table).plays;
            return plays[Math.floor(rng() * plays.length)];
          })();
    G = applyHandPlay(G, player, play);
    steps++;
  }
  return { winner: G.winner, hands, steps, totals: G.matchScore };
}

describe('bot in full matches', () => {
  it('plays fairly and finishes matches against a random legal player', () => {
    const results: MatchResult[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      // The bot sits in seat 1 and leads on odd hands; the random player uses its real hand only.
      const r = playMatch(seed * 104729, { '0': 'random', '1': 'bot' });
      results.push(r);
      expect(['0', '1']).toContain(r.winner);
      expect(r.totals[r.winner]).toBeGreaterThanOrEqual(21);
      expect(r.totals['0'] === r.totals['1']).toBe(false);
    }
    const botWins = results.filter((r) => r.winner === '1').length;
    // The heuristic should comfortably beat random play over a dozen matches.
    expect(botWins).toBeGreaterThanOrEqual(9);

    // Sanity: bot's hand never contains a card it does not own, and its view has no hidden info.
    const G = createInitialState(createDeck(), BOT);
    const view = buildBotView(G, BOT);
    expect(view.hand.every((c) => G.hands[BOT].some((x) => x.id === c.id))).toBe(true);
    expect(view.opponentHandCount).toBe(G.hands[otherPlayer(BOT)].length);
  });

  it('completes bot-vs-bot matches without dead ends', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const r = playMatch(seed * 7919, { '0': 'bot', '1': 'bot' });
      expect(r.totals[r.winner]).toBeGreaterThanOrEqual(21);
      expect(r.totals['0'] === r.totals['1']).toBe(false);
    }
  });
});
