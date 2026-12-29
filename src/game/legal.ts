import {
  MAX_VALUE,
  MIN_BUILD_VALUE,
  handValue,
  isMultipleBuild,
} from './cards';
import type { Card } from './cards';
import {
  canPartition,
  canPartitionForBuild,
  collectionsWithPlayed,
  unionCollections,
} from './partitions';
import type { Build, Play, PlayerId, TableState } from './types';

/*
 * Game values
 * -----------
 * - Played from hand, or held in hand to claim a build: ace 14, 2♠ 15, 10♦ 16,
 *   2–10 pips, jack 11, queen 12, king 13. A played card keeps this value for
 *   the whole play: capturing, starting a build, adding a group, or raising.
 * - Loose on the table (including a card that was trailed): ace 1, 2♠ 2,
 *   10♦ 10, 2–10 pips, jack 11, queen 12, king 13. Loose cards always count by
 *   this value when captured, built upon, added or folded in.
 * - Build values run from 2 to 16; 14 is claimed by holding an ace, 15 by 2♠
 *   and 16 by 10♦. A played ace therefore cannot be used as a 1 in a build: it
 *   counts 14 until it is trailed, and only then becomes a 1 on the table.
 */

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

/**
 * After a play, every build you were the last to add to must still have a
 * matching capturing card in your hand (hand values: ace 14, 2♠ 15, 10♦ 16,
 * J 11, Q 12, K 13).
 */
export function keepsReservations(handAfter: readonly Card[], builds: readonly Build[], player: PlayerId): boolean {
  const held = new Set<number>();
  for (const c of handAfter) held.add(handValue(c));
  for (const b of builds) {
    if (b.lastAddedBy === player && !held.has(b.value)) return false;
  }
  return true;
}

function noDuplicates(ids: readonly string[]): boolean {
  return new Set(ids).size === ids.length;
}

/** Full rules check of a play for `player` holding `hand`, facing `table`. */
export function validatePlay(player: PlayerId, hand: readonly Card[], table: TableState, play: Play): boolean {
  if (!play || typeof play !== 'object' || typeof play.cardId !== 'string' || !play.action) return false;
  const played = hand.find((c) => c.id === play.cardId);
  if (!played) return false;
  const handAfter = hand.filter((c) => c.id !== play.cardId);
  const action = play.action;

  switch (action.type) {
    case 'capture': {
      if (!Array.isArray(action.loose) || !Array.isArray(action.builds)) return false;
      if (!noDuplicates(action.loose) || !noDuplicates(action.builds)) return false;
      if (action.loose.length + action.builds.length === 0) return false;
      const looseCards: Card[] = [];
      for (const id of action.loose) {
        const c = table.loose.find((x) => x.id === id);
        if (!c) return false;
        looseCards.push(c);
      }
      const builds: Build[] = [];
      for (const id of action.builds) {
        const b = table.builds.find((x) => x.id === id);
        if (!b) return false;
        builds.push(b);
      }
      // The played card uses its hand value: ace 14, 2♠ 15, 10♦ 16, J 11,
      // Q 12, K 13, pips. Loose cards always count by their table value, so a
      // table ace is 1 (and a table 2♠ is 2, a table 10♦ is 10).
      const v = handValue(played);
      for (const b of builds) {
        if (b.value !== v) return false;
      }
      if (!canPartition(looseCards, v)) return false;
      const remainingBuilds = table.builds.filter((b) => !action.builds.includes(b.id));
      return keepsReservations(handAfter, remainingBuilds, player);
    }

    case 'build': {
      if (!Array.isArray(action.loose) || action.loose.length === 0) return false;
      if (!noDuplicates(action.loose)) return false;
      const value = action.value;
      if (!Number.isInteger(value) || value < MIN_BUILD_VALUE || value > MAX_VALUE) return false;
      const extra: Card[] = [];
      for (const id of action.loose) {
        const c = table.loose.find((x) => x.id === id);
        if (!c) return false;
        extra.push(c);
      }
      // The played card counts by its hand value (ace 14, 2♠ 15, 10♦ 16);
      // loose table cards count by their table values.
      const cards = [played, ...extra];
      if (!canPartitionForBuild(played, extra, value)) return false;
      const newBuild: Build = {
        id: '__new__',
        cards,
        value,
        multiple: isMultipleBuild(played, extra, value),
        lastAddedBy: player,
      };
      return keepsReservations(handAfter, [...table.builds, newBuild], player);
    }

    case 'add': {
      const target = table.builds.find((b) => b.id === action.buildId);
      if (!target) return false;
      const value = action.value;
      if (!Number.isInteger(value) || value < MIN_BUILD_VALUE || value > MAX_VALUE) return false;
      if (!Array.isArray(action.loose) || !noDuplicates(action.loose)) return false;
      const extra: Card[] = [];
      for (const id of action.loose) {
        const c = table.loose.find((x) => x.id === id);
        if (!c) return false;
        extra.push(c);
      }
      let folded: Build | undefined;
      if (action.foldedBuildId !== undefined) {
        if (typeof action.foldedBuildId !== 'string' || action.foldedBuildId === target.id) return false;
        folded = table.builds.find((b) => b.id === action.foldedBuildId);
        if (!folded) return false;
      }

      if (value === target.value) {
        // Add group(s) at the existing value: the played card (by hand value)
        // plus loose helpers (by table value) form groups equal to the build's
        // value. A played ace counts 14 here, not 1.
        if (folded) return false;
        const added = [played, ...extra];
        if (!canPartitionForBuild(played, extra, target.value)) return false;
        const updated: Build = {
          ...target,
          cards: [...target.cards, ...added],
          multiple: true,
          lastAddedBy: player,
        };
        const resulting = table.builds.map((b) => (b.id === target.id ? updated : b));
        return keepsReservations(handAfter, resulting, player);
      }

      if (value < target.value) return false;

      // Raise a single build owned by the opponent by the played card's hand
      // value (ace adds 14, 2♠ adds 15, 10♦ adds 16), to at most 16. You may
      // not raise your own build, and you may not fold another own build in.
      if (target.lastAddedBy === player) return false;
      if (target.multiple) return false;
      const newValue = target.value + handValue(played);
      if (value !== newValue || newValue > MAX_VALUE) return false;
      if (extra.length > 0 && !canPartition(extra, newValue)) return false;
      if (folded && (folded.multiple || folded.value !== newValue || folded.lastAddedBy === player)) {
        return false;
      }
      const cards = [...target.cards, played, ...extra, ...(folded ? folded.cards : [])];
      const updated: Build = {
        ...target,
        cards,
        value: newValue,
        multiple: extra.length > 0 || folded !== undefined,
        lastAddedBy: player,
      };
      const resulting: Build[] = [];
      for (const b of table.builds) {
        if (b.id === target.id) resulting.push(updated);
        else if (folded && b.id === folded.id) continue;
        else resulting.push(b);
      }
      return keepsReservations(handAfter, resulting, player);
    }

    case 'trail': {
      // You may not trail while you are the last to have added to a build.
      if (table.builds.some((b) => b.lastAddedBy === player)) return false;
      return true;
    }

    default:
      return false;
  }
}

/* ------------------------------------------------------------------ */
/* Legal-play generation                                                */
/* ------------------------------------------------------------------ */

/** Canonical key for a play (insensitive to the order of id lists). */
export function playKey(play: Play): string {
  const a = play.action;
  switch (a.type) {
    case 'capture':
      return `capture|${play.cardId}|${[...a.loose].sort().join(',')}|${[...a.builds].sort().join(',')}`;
    case 'build':
      return `build|${play.cardId}|${a.value}|${[...a.loose].sort().join(',')}`;
    case 'add':
      return `add|${play.cardId}|${a.buildId}|${a.value}|${[...a.loose].sort().join(',')}|${a.foldedBuildId ?? ''}`;
    case 'trail':
      return `trail|${play.cardId}`;
  }
}

function subsetsOf<T>(items: readonly T[]): T[][] {
  const out: T[][] = [[]];
  for (const item of items) {
    const n = out.length;
    for (let i = 0; i < n; i++) out.push([...out[i], item]);
  }
  return out;
}

/** Per-hand-card caps used to keep crowded tables fast and the chooser usable. */
export interface PlayLimits {
  captures: number;
  builds: number;
  adds: number;
}

export const DEFAULT_PLAY_LIMITS: PlayLimits = { captures: 20, builds: 10, adds: 14 };

const UNLIMITED: PlayLimits = { captures: Infinity, builds: Infinity, adds: Infinity };

export interface LegalPlaysResult {
  plays: Play[];
  /** True when a crowded table forced some legal options to be left out. */
  truncated: boolean;
}

/**
 * Every legal play for `player` holding `hand` with `table` in front of them.
 * Exact and unbounded — intended for tests and small positions. On very crowded
 * tables the number of mathematically legal plays is enormous; runtime callers
 * (UI and bot) use generateLegalPlaysLimited instead.
 */
export function generateLegalPlays(player: PlayerId, hand: readonly Card[], table: TableState): Play[] {
  return collectLegalPlays(player, hand, table, UNLIMITED).plays;
}

/**
 * Legal plays for real play: the same set as generateLegalPlays, but each hand
 * card lists at most `captures`, `builds` and `adds` options. When a category is
 * cut short, the strongest options (by a simple points/spades/cards heuristic)
 * come first and `truncated` is set. Trail is always included when legal.
 */
export function generateLegalPlaysLimited(
  player: PlayerId,
  hand: readonly Card[],
  table: TableState,
  limits: Partial<PlayLimits> = {},
): LegalPlaysResult {
  return collectLegalPlays(player, hand, table, { ...DEFAULT_PLAY_LIMITS, ...limits });
}

function collectLegalPlays(
  player: PlayerId,
  hand: readonly Card[],
  table: TableState,
  limits: PlayLimits,
): LegalPlaysResult {
  const plays: Play[] = [];
  const seen = new Set<string>();
  let truncated = false;

  /**
   * Validate and record a play if it is new. Returns 'full' (and flags the
   * result as truncated) when the category budget is already used up.
   */
  const tryAdd = (play: Play, used: number, budget: number): 'added' | 'skipped' | 'full' => {
    const key = playKey(play);
    if (seen.has(key)) return 'skipped';
    if (!validatePlay(player, hand, table, play)) return 'skipped';
    if (used >= budget) {
      truncated = true;
      return 'full';
    }
    seen.add(key);
    plays.push(play);
    return 'added';
  };

  const loose = table.loose;
  const ownedBuild = table.builds.some((b) => b.lastAddedBy === player);
  const capped = Number.isFinite(limits.captures) || Number.isFinite(limits.builds) || Number.isFinite(limits.adds);

  for (const card of hand) {
    const handAfter = hand.filter((c) => c.id !== card.id);
    // Values you can still hold to claim a build: ace 14, J 11, Q 12, K 13, pips.
    const heldAfter = new Set<number>();
    for (const c of handAfter) heldAfter.add(handValue(c));

    // A played card keeps its hand value for the whole play: capturing,
    // building, adding a group and raising. Loose table cards use table values.
    const playedValue = handValue(card);

    // --- Captures ---------------------------------------------------
    if (limits.captures > 0) {
      // One spare union lets tryAdd notice that further captures exist.
      // Loose cards count by table value, so a played ace (14) needs real
      // 14-groups such as king + ace; a lone table ace is only worth 1.
      const looseUnions = unionCollections(loose, playedValue, capped ? limits.captures + 1 : Infinity);
      const matchingBuildsAll = table.builds.filter((b) => b.value === playedValue);
      // Values shared by more than eight builds are practically impossible;
      // avoid building 2^n subsets for them in capped mode.
      const matchingBuilds = capped ? matchingBuildsAll.slice(0, 8) : matchingBuildsAll;
      const buildChoices = subsetsOf(matchingBuilds);
      let count = 0;
      outerCapture: for (const u of looseUnions) {
        for (const bs of buildChoices) {
          if (u.length === 0 && bs.length === 0) continue;
          const res = tryAdd(
            {
              cardId: card.id,
              action: { type: 'capture', loose: u.map((c) => c.id), builds: bs.map((b) => b.id) },
            },
            count,
            limits.captures,
          );
          if (res === 'added') count++;
          else if (res === 'full') break outerCapture;
        }
      }
    }

    // --- New builds (rule 3) ----------------------------------------
    // Any card may build; a build's value must be capturable by a card you
    // still hold, so candidate values are the hand values left after playing.
    if (limits.builds > 0) {
      let count = 0;
      outerBuild: for (const value of [...heldAfter].sort((a, b) => a - b)) {
        if (value < MIN_BUILD_VALUE || value > MAX_VALUE) continue;
        // A couple of spares cover the empty-loose and invalid candidates so a
        // capped category can still fill its budget.
        const selections = collectionsWithPlayed(
          card,
          loose,
          value,
          capped ? Math.max(1, limits.builds - count + 2) : Infinity,
        );
        for (const u of selections) {
          if (u.length === 0) continue; // a build must use at least one table card
          const res = tryAdd(
            { cardId: card.id, action: { type: 'build', loose: u.map((c) => c.id), value } },
            count,
            limits.builds,
          );
          if (res === 'added') count++;
          else if (res === 'full') break outerBuild;
        }
      }
    }

    // --- Adding to builds (rules 5.1 and 5.2) -----------------------
    if (limits.adds > 0) {
      let count = 0;
      outerAdd: for (const target of table.builds) {
        // 5.1 — raise a single opponent-owned build by the played card's hand
        // value (ace 14, 2♠ 15, 10♦ 16), up to a maximum of 16. Your own builds
        // can never be raised, and your own builds can never be folded in.
        if (!target.multiple && target.lastAddedBy !== player) {
          const newValue = target.value + playedValue;
          if (newValue <= MAX_VALUE && heldAfter.has(newValue)) {
            const looseChoices = unionCollections(
              loose,
              newValue,
              capped ? Math.max(1, limits.adds - count + 2) : Infinity,
            );
            const foldables = table.builds.filter(
              (f) =>
                f.id !== target.id && f.lastAddedBy !== player && !f.multiple && f.value === newValue,
            );
            const foldChoices: (string | undefined)[] = [undefined, ...foldables.map((f) => f.id)];
            for (const foldId of foldChoices) {
              for (const u of looseChoices) {
                const res = tryAdd(
                  {
                    cardId: card.id,
                    action: {
                      type: 'add',
                      buildId: target.id,
                      loose: u.map((c) => c.id),
                      ...(foldId !== undefined ? { foldedBuildId: foldId } : {}),
                      value: newValue,
                    },
                  },
                  count,
                  limits.adds,
                );
                if (res === 'added') count++;
                else if (res === 'full') break outerAdd;
              }
            }
          }
        }
        // 5.2 — add matching group(s) at the build's current value.
        if (playedValue <= target.value && heldAfter.has(target.value)) {
          const selections = collectionsWithPlayed(
            card,
            loose,
            target.value,
            capped ? Math.max(1, limits.adds - count + 2) : Infinity,
          );
          for (const u of selections) {
            const res = tryAdd(
              {
                cardId: card.id,
                action: { type: 'add', buildId: target.id, loose: u.map((c) => c.id), value: target.value },
              },
              count,
              limits.adds,
            );
            if (res === 'added') count++;
            else if (res === 'full') break outerAdd;
          }
        }
      }
    }

    // --- Trail --------------------------------------------------------
    if (!ownedBuild) tryAdd({ cardId: card.id, action: { type: 'trail' } }, 0, Infinity);
  }

  return { plays, truncated };
}
