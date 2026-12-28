import { isMultipleBuild } from './cards';
import { validatePlay } from './legal';
import type { Build, CoreState, Play, PlayerId } from './types';

export interface CorePlayResult {
  core: CoreState;
  /** True when this play was a capture that emptied the table. */
  swept: boolean;
}

/**
 * Apply one legal play for `player` to the table/hands/piles. Pure: returns a
 * new CoreState and never mutates the input. Throws if the play is illegal.
 * Human-readable log text is added by the caller (hand.ts).
 */
export function applyPlayCore(core: CoreState, player: PlayerId, play: Play): CorePlayResult {
  const hand = core.hands[player];
  if (!validatePlay(player, hand, core.table, play)) {
    throw new Error(`Illegal play: ${JSON.stringify(play)}`);
  }
  const played = hand.find((c) => c.id === play.cardId);
  if (!played) throw new Error(`Illegal play: ${JSON.stringify(play)}`);
  const handAfter = hand.filter((c) => c.id !== play.cardId);
  const action = play.action;

  let table = core.table;
  let captured = core.captured;
  let sweeps = core.sweeps;
  let lastCapturer = core.lastCapturer;
  let nextBuildSeq = core.nextBuildSeq;
  let swept = false;

  switch (action.type) {
    case 'capture': {
      const looseTaken = new Set(action.loose);
      const buildsTaken = new Set(action.builds);
      const takenLoose = core.table.loose.filter((c) => looseTaken.has(c.id));
      const takenBuilds = core.table.builds.filter((b) => buildsTaken.has(b.id));
      const takenCards = [played, ...takenLoose, ...takenBuilds.flatMap((b) => b.cards)];
      const loose = core.table.loose.filter((c) => !looseTaken.has(c.id));
      const builds = core.table.builds.filter((b) => !buildsTaken.has(b.id));
      swept = loose.length === 0 && builds.length === 0;
      table = { loose, builds };
      captured = { ...core.captured, [player]: [...core.captured[player], ...takenCards] };
      sweeps = { ...core.sweeps, [player]: core.sweeps[player] + (swept ? 1 : 0) };
      lastCapturer = player;
      break;
    }

    case 'build': {
      const looseIds = new Set(action.loose);
      const extra = core.table.loose.filter((c) => looseIds.has(c.id));
      const cards = [played, ...extra];
      const build: Build = {
        id: `b${nextBuildSeq}`,
        cards,
        value: action.value,
        multiple: isMultipleBuild(played, extra, action.value),
        lastAddedBy: player,
      };
      nextBuildSeq += 1;
      table = {
        loose: core.table.loose.filter((c) => !looseIds.has(c.id)),
        builds: [...core.table.builds, build],
      };
      break;
    }

    case 'add': {
      const looseIds = new Set(action.loose);
      const extra = core.table.loose.filter((c) => looseIds.has(c.id));
      const target = core.table.builds.find((b) => b.id === action.buildId);
      if (!target) throw new Error(`Illegal play: ${JSON.stringify(play)}`);
      const folded = action.foldedBuildId
        ? core.table.builds.find((b) => b.id === action.foldedBuildId)
        : undefined;
      const raised = action.value !== target.value;
      const updated: Build = {
        ...target,
        cards: [...target.cards, played, ...extra, ...(folded ? folded.cards : [])],
        value: action.value,
        // A 5.1 raise stays single unless something is folded in; a 5.2 add is
        // always multiple (the played card forms at least one new group).
        multiple: raised ? extra.length > 0 || folded !== undefined : true,
        lastAddedBy: player,
      };
      const builds: Build[] = [];
      for (const b of core.table.builds) {
        if (b.id === target.id) builds.push(updated);
        else if (folded && b.id === folded.id) continue;
        else builds.push(b);
      }
      table = {
        loose: core.table.loose.filter((c) => !looseIds.has(c.id)),
        builds,
      };
      break;
    }

    case 'trail': {
      table = { loose: [...core.table.loose, played], builds: core.table.builds };
      break;
    }
  }

  const nextCore: CoreState = {
    hands: { ...core.hands, [player]: handAfter },
    table,
    captured,
    sweeps,
    lastCapturer,
    nextBuildSeq,
  };

  return { core: nextCore, swept };
}
