import type { Card } from './cards';

export type PlayerId = '0' | '1';

export const PLAYERS: readonly PlayerId[] = ['0', '1'];
/** The human always plays seat 0; the bot sits in seat 1. */
export const HUMAN: PlayerId = '0';
export const BOT: PlayerId = '1';

/** First player to reach this many points wins the match. */
export const TARGET_SCORE = 21;
/** Cards dealt to each player for every deal. */
export const DEAL_SIZE = 4;
/** Face-up cards dealt to the table before the first deal. */
export const INITIAL_TABLE_SIZE = 4;

export function otherPlayer(player: PlayerId): PlayerId {
  return player === '0' ? '1' : '0';
}

/**
 * A build on the table. All cards are locked together and only a numeral card of
 * `value` can capture them.
 */
export interface Build {
  id: string;
  cards: Card[];
  /** Announced capturing value, 2..16 (claimed by holding a card of that hand value). */
  value: number;
  /** True once the build contains two or more groups each worth `value`. */
  multiple: boolean;
  /** The player who most recently added a card to this build. */
  lastAddedBy: PlayerId;
}

export interface TableState {
  loose: Card[];
  builds: Build[];
}

export type PlayAction =
  | {
      /** Capture the listed loose cards and listed builds with the played card. */
      type: 'capture';
      loose: string[];
      builds: string[];
    }
  | {
      /** Create a new build from the played card plus the listed loose cards. */
      type: 'build';
      loose: string[];
      value: number;
    }
  | {
      /**
       * Add the played card to an existing build.
       * - `value === build.value`: add the played card (plus loose cards) as new
       *   group(s) of the same value (rule 5.2); the build becomes multiple.
       *   This is legal on any build, including your own.
       * - `value > build.value`: raise a single build owned by the opponent to
       *   `value` = old value + played card, optionally folding in loose groups
       *   equal to `value` and at most one existing single build of that value
       *   that you do not own (rule 5.1). You may never raise your own build or
       *   fold one of your own builds in.
       */
      type: 'add';
      buildId: string;
      loose: string[];
      foldedBuildId?: string;
      value: number;
    }
  | { type: 'trail' };

/** A complete, serialisable description of one turn's play. */
export interface Play {
  cardId: string;
  action: PlayAction;
}

export interface ScoreBreakdown {
  mostCards: number;
  mostSpades: number;
  aces: number;
  bigCasino: number;
  littleCasino: number;
  sweeps: number;
  total: number;
}

export interface HandSummary {
  handNumber: number;
  /** Points earned in this hand, including sweep points. */
  points: Record<PlayerId, number>;
  breakdown: Record<PlayerId, ScoreBreakdown>;
  /** Cumulative match totals after this hand. */
  totals: Record<PlayerId, number>;
  sweeps: Record<PlayerId, number>;
  cardCounts: Record<PlayerId, number>;
  residueTo: PlayerId | null;
  residueCards: number;
  /** Set when this hand decided the match. */
  winner: PlayerId | null;
}

export interface ActionLog {
  player: PlayerId;
  play: Play;
  /** Human-readable sentence, e.g. "You capture 3 cards with 7♦: …". */
  text: string;
  /** True when the capture cleared the table. */
  swept?: boolean;
}

/** One played turn in a hand's move log. */
export interface MoveRecord extends ActionLog {
  handNumber: number;
  /** 1-based position of the move within its hand. */
  moveNumber: number;
}

/** Archive of one hand, enough to replay it for move-history review. */
export interface HandArchive {
  handNumber: number;
  dealer: PlayerId;
  /** Full shuffled deck at the start of the hand (deal order). */
  deck: Card[];
  /** Match score before this hand started. */
  startingMatchScore: Record<PlayerId, number>;
  moves: MoveRecord[];
  /** Set once the hand has been scored. */
  summary: HandSummary | null;
}

/** Parts of the position that a single play reads and changes. */
export interface CoreState {
  hands: Record<PlayerId, Card[]>;
  table: TableState;
  captured: Record<PlayerId, Card[]>;
  sweeps: Record<PlayerId, number>;
  lastCapturer: PlayerId | null;
  nextBuildSeq: number;
}

/** Full game state held by boardgame.io. */
export interface CassinoState extends CoreState {
  /** Face-down stock; the next card to be dealt is at index 0. */
  deck: Card[];
  dealer: PlayerId;
  /** Turn order for the current hand: [leader, dealer]. */
  playOrder: PlayerId[];
  handNumber: number;
  matchScore: Record<PlayerId, number>;
  handHistory: HandSummary[];
  /** Per-hand archives (deal order + moves), used by the history review. */
  handArchive: HandArchive[];
  lastHand: HandSummary | null;
  lastAction: ActionLog | null;
  /** Short status note, e.g. "New deal — 4 cards each". */
  notice: string | null;
  /** True once the last card of a hand has been played and scored. */
  handComplete: boolean;
  winner: PlayerId | null;
}
