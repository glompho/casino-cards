import { cardPoints, handValue, handValueCounts } from './cards';
import type { Card } from './cards';
import { applyPlayCore } from './apply';
import { scoreHandWithResidue } from './hand';
import { generateLegalPlaysLimited } from './legal';
import { BOT, otherPlayer } from './types';
import type { CassinoState, CoreState, Play, PlayerId } from './types';

/** How many cards in a full deck share each in-hand value, derived from the deck. */
const COPIES_BY_HAND_VALUE = handValueCounts();

/**
 * Exactly the information the bot is allowed to use: its own hand plus public
 * information. It never sees the deck order or the opponent's hand.
 */
export interface BotView {
  botId: PlayerId;
  hand: Card[];
  table: CassinoState['table'];
  captured: Record<PlayerId, Card[]>;
  sweeps: Record<PlayerId, number>;
  deckCount: number;
  opponentHandCount: number;
}

export function buildBotView(G: CassinoState, botId: PlayerId = BOT): BotView {
  return {
    botId,
    hand: G.hands[botId],
    table: G.table,
    captured: G.captured,
    sweeps: G.sweeps,
    deckCount: G.deck.length,
    opponentHandCount: G.hands[otherPlayer(botId)].length,
  };
}

/** Rough value of holding a card or having it in your pile. */
function keepValue(card: Card): number {
  let value = 0.12; // generic card toward most cards (3 points)
  if (card.suit === 'S') value += 0.18; // toward most spades (1 point)
  value += cardPoints(card); // aces 1 each, 10♦ 2, 2♠ 1
  return value;
}

function pileValue(cards: readonly Card[]): number {
  return cards.reduce((sum, c) => sum + keepValue(c), 0);
}

/**
 * Probability that the opponent's current hand contains at least one numeral
 * card of `value`, given only the cards the bot can see. Hypergeometric.
 */
export function stealProbability(view: BotView, after: CoreState, value: number): number {
  const unseen = view.deckCount + view.opponentHandCount;
  const handSize = view.opponentHandCount;
  if (unseen <= 0 || handSize <= 0) return 0;
  let visible = 0;
  // Only one rank can capture a build of `value` (aces for 14, kings for 13, ...).
  const count = (cards: readonly Card[]) => {
    for (const c of cards) if (handValue(c) === value) visible++;
  };
  count(after.hands[view.botId]);
  count(after.captured['0']);
  count(after.captured['1']);
  count(after.table.loose);
  for (const b of after.table.builds) count(b.cards);
  const totalCopies = COPIES_BY_HAND_VALUE[value] ?? 0;
  const unseenCopies = Math.max(0, totalCopies - visible);
  if (unseenCopies === 0) return 0;
  const safe = unseen - unseenCopies;
  if (safe < handSize) return 1;
  let pNone = 1;
  for (let i = 0; i < handSize; i++) pNone *= (safe - i) / (unseen - i);
  return 1 - pNone;
}

function simulateCore(view: BotView): CoreState {
  const bot = view.botId;
  const opp = otherPlayer(bot);
  const hands = {} as Record<PlayerId, Card[]>;
  hands[bot] = view.hand;
  hands[opp] = [];
  return {
    hands,
    table: view.table,
    captured: view.captured,
    sweeps: view.sweeps,
    lastCapturer: null,
    nextBuildSeq: 9000,
  };
}

/** Score the position from the bot's point of view (higher is better). */
function evaluate(view: BotView, after: CoreState, handEnds: boolean): number {
  const bot = view.botId;
  const opp = otherPlayer(bot);

  if (handEnds) {
    // Final play of the hand: compute the exact hand result (residue included).
    const { points } = scoreHandWithResidue(
      after.captured,
      after.sweeps,
      after.table,
      after.lastCapturer,
    );
    return points[bot] - points[opp];
  }

  let score = 0;

  // Cards already banked, and sweeps banked.
  score += pileValue(after.captured[bot]) - pileValue(after.captured[opp]);
  score += (after.sweeps[bot] - after.sweeps[opp]) * 1.15;

  // Cards still in hand are future material (small weight; avoids hoarding).
  score += pileValue(after.hands[bot]) * 0.22;

  // Loose cards on the table are likely to be collected by the opponent next.
  const exposed = after.table.loose.reduce((sum, c) => sum + keepValue(c), 0);
  score -= exposed * 0.5;

  // Builds.
  for (const b of after.table.builds) {
    const value = b.cards.reduce((sum, c) => sum + keepValue(c), 0);
    if (b.lastAddedBy === bot) {
      // We hold the capturing card. If the opponent cannot steal, we bank this
      // next turn; if they can, they take it instead.
      const p = stealProbability(view, after, b.value);
      score += (1 - 2 * p) * value;
    } else {
      // Their build, and they hold the capturing card: it is as good as banked.
      score -= value * 0.85;
    }
  }

  return score;
}

/**
 * True when a play hands the opponent an obviously capturable build:
 * - adding a same-value group to a build the opponent owns (rule 5.2), or
 * - starting a new build whose value matches any opponent-owned build.
 *
 * Opponent-owned builds were started by a player who (by reservation) holds
 * the matching card and moves next, so they will capture immediately. Raises
 * stay allowed: the raiser needs the new value, which the old owner is not
 * guaranteed to hold.
 */
export function giftsOpponentBuild(view: BotView, play: Play): boolean {
  const action = play.action;
  const opponentOwnsValue = (value: number) =>
    view.table.builds.some((b) => b.lastAddedBy !== view.botId && b.value === value);
  if (action.type === 'build') return opponentOwnsValue(action.value);
  if (action.type === 'add') {
    const target = view.table.builds.find((b) => b.id === action.buildId);
    return (
      target !== undefined &&
      target.lastAddedBy !== view.botId &&
      action.value === target.value &&
      opponentOwnsValue(action.value)
    );
  }
  return false;
}

/**
 * Pick a play for the bot. Deterministic, and fair: it reads only `view`.
 */
export function chooseBotPlay(view: BotView): Play {
  // Bounded, best-first candidates keep the bot fast on crowded tables; on
  // normal positions the cap is never reached and every legal play is weighed.
  const { plays } = generateLegalPlaysLimited(view.botId, view.hand, view.table);
  if (plays.length === 0) throw new Error('Bot has no legal play');

  const bot = view.botId;
  const base = simulateCore(view);

  const filtered = plays.filter((play) => !giftsOpponentBuild(view, play));
  // Defensive fallback: never leave the bot without a legal play.
  const candidates = filtered.length > 0 ? filtered : plays;

  let best = candidates[0];
  let bestScore = -Infinity;

  for (const play of candidates) {
    const { core } = applyPlayCore(base, bot, play);
    const handEnds =
      core.hands[bot].length === 0 && view.opponentHandCount === 0 && view.deckCount === 0;
    let score = evaluate(view, core, handEnds);

    // Tiny tie-breakers: prefer banking cards now, then building, then trailing.
    if (play.action.type === 'capture') score += 0.002;
    else if (play.action.type === 'build' || play.action.type === 'add') score += 0.001;

    if (score > bestScore) {
      bestScore = score;
      best = play;
    }
  }
  return best;
}
