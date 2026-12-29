import { isAce, isBigCasino, isLittleCasino, SCORE_POINTS, sortCards } from './cards';
import type { Card } from './cards';
import { applyPlayCore } from './apply';
import { describePlay } from './labels';
import {
  BOT,
  DEAL_SIZE,
  HUMAN,
  INITIAL_TABLE_SIZE,
  PLAYERS,
  TARGET_SCORE,
  otherPlayer,
} from './types';
import type {
  ActionLog,
  CassinoState,
  HandArchive,
  HandSummary,
  MoveRecord,
  Play,
  PlayerId,
  ScoreBreakdown,
  TableState,
} from './types';

export interface ScoreResult {
  points: Record<PlayerId, number>;
  breakdown: Record<PlayerId, ScoreBreakdown>;
}

/**
 * Score one completed hand. 11 base points plus 1 per sweep:
 * most cards 3, most spades 1, each ace 1, 10♦ 2, 2♠ 1, each sweep 1.
 * Ties for most cards or most spades award nothing.
 */
export function scoreHand(
  captured: Record<PlayerId, readonly Card[]>,
  sweeps: Record<PlayerId, number>,
): ScoreResult {
  const breakdown = {} as Record<PlayerId, ScoreBreakdown>;
  for (const p of PLAYERS) {
    const opp = otherPlayer(p);
    const cards = captured[p];
    const mostCards = cards.length > captured[opp].length ? SCORE_POINTS.mostCards : 0;
    const spades = cards.filter((c) => c.suit === 'S').length;
    const oppSpades = captured[opp].filter((c) => c.suit === 'S').length;
    const mostSpades = spades > oppSpades ? SCORE_POINTS.mostSpades : 0;
    const aces = cards.filter(isAce).length * SCORE_POINTS.ace;
    const bigCasino = cards.some(isBigCasino) ? SCORE_POINTS.bigCasino : 0;
    const littleCasino = cards.some(isLittleCasino) ? SCORE_POINTS.littleCasino : 0;
    const sweepPoints = sweeps[p] * SCORE_POINTS.sweep;
    breakdown[p] = {
      mostCards,
      mostSpades,
      aces,
      bigCasino,
      littleCasino,
      sweeps: sweepPoints,
      total: mostCards + mostSpades + aces + bigCasino + littleCasino + sweepPoints,
    };
  }
  return {
    points: { '0': breakdown['0'].total, '1': breakdown['1'].total },
    breakdown,
  };
}

export interface HandOutcome extends ScoreResult {
  /** Captured piles after the residue has been handed to the last capturer. */
  captured: Record<PlayerId, Card[]>;
  residueTo: PlayerId | null;
  residueCards: number;
}

/**
 * Score a hand after adding any cards left on the table (the residue) to the
 * last capturer. The residue never counts as a sweep.
 */
export function scoreHandWithResidue(
  captured: Record<PlayerId, readonly Card[]>,
  sweeps: Record<PlayerId, number>,
  table: TableState,
  lastCapturer: PlayerId | null,
): HandOutcome {
  const residueCards = [...table.loose, ...table.builds.flatMap((b) => b.cards)];
  const finalCaptured: Record<PlayerId, Card[]> = {
    '0': [...captured['0']],
    '1': [...captured['1']],
  };
  const residueTo = lastCapturer !== null && residueCards.length > 0 ? lastCapturer : null;
  if (residueTo !== null) {
    finalCaptured[residueTo] = [...finalCaptured[residueTo], ...residueCards];
  }
  const { points, breakdown } = scoreHand(finalCaptured, sweeps);
  return { points, breakdown, captured: finalCaptured, residueTo, residueCards: residueCards.length };
}

/**
 * Decide the match winner from cumulative totals. Returns null if the match
 * continues (nobody at the target, or both reach it with equal totals).
 */
export function decideWinner(totals: Record<PlayerId, number>): PlayerId | null {
  const reached0 = totals['0'] >= TARGET_SCORE;
  const reached1 = totals['1'] >= TARGET_SCORE;
  if (!reached0 && !reached1) return null;
  if (reached0 && reached1) {
    if (totals['0'] === totals['1']) return null; // tied at the target: another hand
    return totals['0'] > totals['1'] ? '0' : '1';
  }
  return reached0 ? '0' : '1';
}

function emptyScore(): Record<PlayerId, number> {
  return { '0': 0, '1': 0 };
}

function emptyPiles(): Record<PlayerId, Card[]> {
  return { '0': [], '1': [] };
}

/** Replace the archive entry for one hand, leaving the others untouched. */
function updateArchive(
  archives: readonly HandArchive[],
  handNumber: number,
  update: (archive: HandArchive) => HandArchive,
): HandArchive[] {
  return archives.map((archive) => (archive.handNumber === handNumber ? update(archive) : archive));
}

/** Start a fresh archive for a newly dealt hand. */
function newArchive(
  handNumber: number,
  dealer: PlayerId,
  shuffledDeck: readonly Card[],
  startingMatchScore: Record<PlayerId, number>,
): HandArchive {
  return {
    handNumber,
    dealer,
    deck: [...shuffledDeck],
    startingMatchScore: { ...startingMatchScore },
    moves: [],
    summary: null,
  };
}

/**
 * Close the current hand: the last player to capture takes any cards left on
 * the table (the residue, never a sweep), score the hand, update match totals
 * and decide whether the match is over.
 */
export function finishHand(G: CassinoState): CassinoState {
  const { points, breakdown, captured, residueTo, residueCards } = scoreHandWithResidue(
    G.captured,
    G.sweeps,
    G.table,
    G.lastCapturer,
  );

  const totals: Record<PlayerId, number> = {
    '0': G.matchScore['0'] + points['0'],
    '1': G.matchScore['1'] + points['1'],
  };
  const winner = decideWinner(totals);

  const summary: HandSummary = {
    handNumber: G.handNumber,
    points,
    breakdown,
    totals,
    sweeps: { '0': G.sweeps['0'], '1': G.sweeps['1'] },
    cardCounts: { '0': captured['0'].length, '1': captured['1'].length },
    residueTo,
    residueCards,
    winner,
  };

  return {
    ...G,
    table: { loose: [], builds: [] },
    captured,
    matchScore: totals,
    lastHand: summary,
    handHistory: [...G.handHistory, summary],
    handArchive: updateArchive(G.handArchive, G.handNumber, (archive) => ({ ...archive, summary })),
    handComplete: true,
    winner,
    notice: winner !== null ? 'Match complete' : `Hand ${G.handNumber} complete`,
  };
}

/**
 * Apply one legal play by `player` to the full game state, then either deal
 * the next four cards each or finish the hand if the stock is empty.
 */
export function applyHandPlay(G: CassinoState, player: PlayerId, play: Play): CassinoState {
  if (G.handComplete || G.winner !== null) throw new Error('The hand is already complete');
  const subject = player === HUMAN ? 'You' : 'Bot';
  const { core, swept } = applyPlayCore(G, player, play);
  const log: ActionLog = {
    player,
    play,
    text: describePlay(play, G.hands[player], G.table, subject),
    ...(swept ? { swept: true } : {}),
  };
  const handArchive = updateArchive(G.handArchive, G.handNumber, (archive) => {
    const move: MoveRecord = {
      ...log,
      handNumber: G.handNumber,
      moveNumber: archive.moves.length + 1,
    };
    return { ...archive, moves: [...archive.moves, move] };
  });
  let next: CassinoState = { ...G, ...core, lastAction: log, notice: null, handArchive };

  if (next.hands['0'].length === 0 && next.hands['1'].length === 0) {
    if (next.deck.length > 0) {
      const dealt = next.deck.slice(0, DEAL_SIZE * 2);
      const rest = next.deck.slice(DEAL_SIZE * 2);
      next = {
        ...next,
        deck: rest,
        hands: {
          '0': sortCards(dealt.slice(0, DEAL_SIZE)),
          '1': sortCards(dealt.slice(DEAL_SIZE, DEAL_SIZE * 2)),
        },
        notice: rest.length === 0 ? 'Last deal — 4 cards each' : 'New deal — 4 cards each',
      };
    } else {
      next = finishHand(next);
    }
  }
  return next;
}

interface DealtCards {
  deck: Card[];
  hands: Record<PlayerId, Card[]>;
  table: Card[];
}

/** Deal a fresh hand: 4 cards to each player (leader first) and 4 to the table. */
function dealNewHand(shuffledDeck: Card[], leader: PlayerId): DealtCards {
  const hands = emptyPiles();
  hands[leader] = sortCards(shuffledDeck.slice(0, DEAL_SIZE));
  hands[otherPlayer(leader)] = sortCards(shuffledDeck.slice(DEAL_SIZE, DEAL_SIZE * 2));
  return {
    deck: shuffledDeck.slice(DEAL_SIZE * 2 + INITIAL_TABLE_SIZE),
    hands,
    table: shuffledDeck.slice(DEAL_SIZE * 2, DEAL_SIZE * 2 + INITIAL_TABLE_SIZE),
  };
}

/** Fresh match: the human leads the first hand; the bot is the first dealer. */
export function createInitialState(shuffledDeck: Card[], dealer: PlayerId = BOT): CassinoState {
  const leader = otherPlayer(dealer);
  const dealt = dealNewHand(shuffledDeck, leader);
  return {
    deck: dealt.deck,
    hands: dealt.hands,
    table: { loose: dealt.table, builds: [] },
    captured: emptyPiles(),
    sweeps: emptyScore(),
    lastCapturer: null,
    nextBuildSeq: 1,
    dealer,
    playOrder: [leader, dealer],
    handNumber: 1,
    matchScore: emptyScore(),
    handHistory: [],
    handArchive: [newArchive(1, dealer, shuffledDeck, emptyScore())],
    lastHand: null,
    lastAction: null,
    notice: leader === HUMAN ? 'You lead the first hand.' : 'Bot leads the first hand.',
    handComplete: false,
    winner: null,
  };
}

/** Begin the next hand of the match with a freshly shuffled deck. */
export function startNextHand(G: CassinoState, shuffledDeck: Card[]): CassinoState {
  const dealer = otherPlayer(G.dealer);
  const leader = otherPlayer(dealer);
  const dealt = dealNewHand(shuffledDeck, leader);
  const handNumber = G.handNumber + 1;
  return {
    ...G,
    deck: dealt.deck,
    hands: dealt.hands,
    table: { loose: dealt.table, builds: [] },
    captured: emptyPiles(),
    sweeps: emptyScore(),
    lastCapturer: null,
    nextBuildSeq: 1,
    dealer,
    playOrder: [leader, dealer],
    handNumber,
    handArchive: [...G.handArchive, newArchive(handNumber, dealer, shuffledDeck, G.matchScore)],
    lastHand: null,
    lastAction: null,
    notice: leader === HUMAN ? `You lead hand ${handNumber}.` : `Bot leads hand ${handNumber}.`,
    handComplete: false,
    winner: null,
  };
}
