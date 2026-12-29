import { handValue } from '../game/cards';
import type { Card } from '../game/cards';
import { playKey, validatePlay } from '../game/legal';
import type { Play, PlayerId, TableState } from '../game/types';

export type ManualAction = 'trail' | 'take' | 'build';

/**
 * Resolve a manual-mode attempt (hand card + chosen action + chosen table
 * targets) into the legal play(s) it describes. Returns an empty list when the
 * selection is not legal, one play when unambiguous, or several plays when the
 * same selection can be announced in more than one legal way (for example a
 * build value choice, or adding to versus raising a build).
 */
export function matchingManualPlays(
  player: PlayerId,
  hand: readonly Card[],
  table: TableState,
  cardId: string,
  action: ManualAction,
  selectedLoose: readonly string[],
  selectedBuilds: readonly string[],
): Play[] {
  const played = hand.find((c) => c.id === cardId);
  if (!played) return [];

  const matches: Play[] = [];
  const seen = new Set<string>();
  const add = (play: Play) => {
    const key = playKey(play);
    if (seen.has(key)) return;
    if (!validatePlay(player, hand, table, play)) return;
    seen.add(key);
    matches.push(play);
  };

  if (action === 'trail') {
    add({ cardId, action: { type: 'trail' } });
    return matches;
  }

  if (action === 'take') {
    add({
      cardId,
      action: { type: 'capture', loose: [...selectedLoose], builds: [...selectedBuilds] },
    });
    return matches;
  }

  // Build: infer the action shape from which table targets are selected.
  if (selectedBuilds.length === 0) {
    if (selectedLoose.length === 0) return matches;
    // A new build's value must be capturable by a card still in hand; try each
    // distinct held value and let the rules validator pick the legal ones.
    const values = new Set<number>();
    for (const card of hand) {
      if (card.id === cardId) continue;
      const value = handValue(card);
      if (value >= 2 && value <= 16) values.add(value);
    }
    for (const value of [...values].sort((a, b) => a - b)) {
      add({ cardId, action: { type: 'build', loose: [...selectedLoose], value } });
    }
    return matches;
  }

  if (selectedBuilds.length === 1) {
    const target = table.builds.find((b) => b.id === selectedBuilds[0]);
    if (!target) return matches;
    // 5.2: add a matching group at the build's current value.
    add({
      cardId,
      action: { type: 'add', buildId: target.id, loose: [...selectedLoose], value: target.value },
    });
    // 5.1: raise a single build by the played card's hand value.
    add({
      cardId,
      action: {
        type: 'add',
        buildId: target.id,
        loose: [...selectedLoose],
        value: target.value + handValue(played),
      },
    });
    return matches;
  }

  if (selectedBuilds.length === 2) {
    // Folding: raise one build and fold in the other. Try both orientations.
    const first = table.builds.find((b) => b.id === selectedBuilds[0]);
    const second = table.builds.find((b) => b.id === selectedBuilds[1]);
    if (!first || !second) return matches;
    for (const [target, folded] of [
      [first, second],
      [second, first],
    ] as const) {
      add({
        cardId,
        action: {
          type: 'add',
          buildId: target.id,
          loose: [...selectedLoose],
          foldedBuildId: folded.id,
          value: target.value + handValue(played),
        },
      });
    }
  }

  return matches;
}

/** Gentle explanation shown when a manual attempt does not match a legal play. */
export function manualActionError(
  player: PlayerId,
  table: TableState,
  action: ManualAction,
  selectedLoose: readonly string[],
  selectedBuilds: readonly string[],
): string {
  if (action === 'trail') {
    return table.builds.some((b) => b.lastAddedBy === player)
      ? "You can't trail while you own a build on the table."
      : "That trail isn't legal right now.";
  }
  if (action === 'take') {
    return selectedLoose.length === 0 && selectedBuilds.length === 0
      ? 'Pick table cards to take first.'
      : "Those table cards don't make a legal take.";
  }
  if (selectedLoose.length === 0 && selectedBuilds.length === 0) {
    return 'Pick table cards to build with first.';
  }
  if (selectedBuilds.length > 2) {
    return 'Pick one build to add to, or two to fold into a raise.';
  }
  return "Those cards don't make a legal build.";
}
