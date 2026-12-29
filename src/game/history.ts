import { applyHandPlay, createInitialState } from './hand';
import type { CassinoState, HandArchive, MoveRecord } from './types';
import { HUMAN } from './types';

export interface HandReplayFrame {
  move: MoveRecord;
  /** State immediately before the move. */
  before: CassinoState;
  /** State immediately after the move. */
  after: CassinoState;
}

/**
 * Replay one archived hand from its stored deal order and move log. The
 * resulting frames match the live state after each play, including deals,
 * captures, sweeps, residue and hand scoring. Pure: the archive is not mutated.
 */
export function replayHand(archive: HandArchive): HandReplayFrame[] {
  const initial = createInitialState([...archive.deck], archive.dealer);
  const leader = initial.playOrder[0];
  let state: CassinoState = {
    ...initial,
    handNumber: archive.handNumber,
    matchScore: { ...archive.startingMatchScore },
    handHistory: [],
    handArchive: [{ ...archive, deck: [...archive.deck], moves: [], summary: null }],
    lastHand: null,
    lastAction: null,
    handComplete: false,
    winner: null,
    notice:
      archive.handNumber === 1
        ? initial.notice
        : leader === HUMAN
          ? `You lead hand ${archive.handNumber}.`
          : `Bot leads hand ${archive.handNumber}.`,
  };

  const frames: HandReplayFrame[] = [];
  for (const move of archive.moves) {
    const before = state;
    const after = applyHandPlay(state, move.player, move.play);
    frames.push({ move, before, after });
    state = after;
  }
  return frames;
}

export interface ReviewDetail {
  /** Short label such as "To your pile" or "Into the 7-build". */
  label: string;
  /** Cards moved by the play: the played card, then affected table cards. */
  cards: string[];
  destination: 'pile' | 'build' | 'loose';
  /** After-state loose cards to highlight on the review board. */
  highlightedLoose: string[];
  /** After-state builds to highlight on the review board. */
  highlightedBuilds: string[];
  sweep: boolean;
}

/** Describe what one replayed play moved, for the read-only review board. */
export function reviewDetail(frame: HandReplayFrame): ReviewDetail {
  const { move, before, after } = frame;
  const action = move.play.action;
  const playedId = move.play.cardId;

  switch (action.type) {
    case 'capture': {
      const builds = action.builds
        .map((id) => before.table.builds.find((b) => b.id === id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b));
      const cards = [playedId, ...action.loose, ...builds.flatMap((b) => b.cards.map((c) => c.id))];
      return {
        label: move.player === HUMAN ? 'To your pile' : "To Bot's pile",
        cards,
        destination: 'pile',
        highlightedLoose: [],
        highlightedBuilds: [],
        sweep: Boolean(move.swept),
      };
    }
    case 'build': {
      const previousIds = new Set(before.table.builds.map((b) => b.id));
      const newBuild = after.table.builds.find(
        (b) => !previousIds.has(b.id) && b.cards.some((c) => c.id === playedId),
      );
      return {
        label: `Into the ${action.value}-build`,
        cards: [playedId, ...action.loose],
        destination: 'build',
        highlightedLoose: [],
        highlightedBuilds: newBuild ? [newBuild.id] : [],
        sweep: false,
      };
    }
    case 'add': {
      const target = before.table.builds.find((b) => b.id === action.buildId);
      const folded = action.foldedBuildId
        ? before.table.builds.find((b) => b.id === action.foldedBuildId)
        : undefined;
      const resulting = after.table.builds.find((b) => b.id === action.buildId);
      const raised = target !== undefined && target.value !== action.value;
      return {
        label: `${raised ? 'Raised' : 'Added'} to the ${resulting?.value ?? action.value}-build`,
        cards: [playedId, ...action.loose, ...(folded ? folded.cards.map((c) => c.id) : [])],
        destination: 'build',
        highlightedLoose: [],
        highlightedBuilds: resulting ? [resulting.id] : [],
        sweep: false,
      };
    }
    case 'trail':
      return {
        label: 'Trailed to the table',
        cards: [playedId],
        destination: 'loose',
        highlightedLoose: [playedId],
        highlightedBuilds: [],
        sweep: false,
      };
  }
}
