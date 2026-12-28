import { cardPoints, handValue, tableValue } from './cards';
import type { Card } from './cards';

/*
 * Subset-sum and partition helpers shared by the rules validation and the
 * legal-play generator. Card values always follow the two Royal value tables:
 * hand values for a card played from hand, table values for loose table cards.
 */

/* ------------------------------------------------------------------ */
/* Priority helpers (ordering only; never change which plays are legal) */
/* ------------------------------------------------------------------ */

/** Rough desirability of winning a card: points first, then spades, then bulk. */
function cardPriority(card: Card): number {
  let value = 0.1; // every card counts toward most cards
  if (card.suit === 'S') value += 0.15; // toward most spades
  value += cardPoints(card); // ace 1, 10♦ 2, 2♠ 1
  return value;
}

function compareIndexLists(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

/** Best-first, deterministic ordering of card-index selections. */
function sortIndexChoices(usable: readonly Card[], choices: number[][]): number[][] {
  return choices
    .map((idxs) => ({
      idxs,
      priority: idxs.reduce((sum, i) => sum + cardPriority(usable[i]), 0),
    }))
    .sort((a, b) => b.priority - a.priority || compareIndexLists(a.idxs, b.idxs))
    .map((c) => c.idxs);
}

/* ------------------------------------------------------------------ */
/* Partition helpers                                                    */
/* ------------------------------------------------------------------ */

/** Index subsets of `usable` whose table values sum exactly to `target`. */
function sumSubsetsIndexed(usable: readonly Card[], target: number): number[][] {
  if (target === 0) return [[]];
  const out: number[][] = [];
  const chosen: number[] = [];
  const rec = (start: number, remaining: number) => {
    if (remaining === 0) {
      out.push([...chosen]);
      return;
    }
    for (let i = start; i < usable.length; i++) {
      const v = tableValue(usable[i]);
      if (v > remaining) continue;
      chosen.push(i);
      rec(i + 1, remaining - v);
      chosen.pop();
    }
  };
  rec(0, target);
  return out;
}

function canPartitionValues(values: readonly number[], target: number): boolean {
  if (!Number.isInteger(target) || target <= 0) return false;
  if (values.some((v) => v > target)) return false;
  if (values.length === 0) return true;
  let total = 0;
  for (const v of values) total += v;
  if (total % target !== 0) return false;
  const sorted = [...values].sort((a, b) => b - a);
  const groupCount = total / target;
  const bins: number[] = [];
  const place = (i: number): boolean => {
    if (i === sorted.length) return true;
    const v = sorted[i];
    const seen = new Set<number>();
    for (let b = 0; b < bins.length; b++) {
      if (seen.has(bins[b])) continue;
      seen.add(bins[b]);
      if (bins[b] + v <= target) {
        bins[b] += v;
        if (place(i + 1)) return true;
        bins[b] -= v;
      }
    }
    if (bins.length < groupCount) {
      bins.push(v);
      if (place(i + 1)) return true;
      bins.pop();
    }
    return false;
  };
  return place(0);
}

/**
 * True if the cards can be split into disjoint groups that each sum to `target`
 * using table values (ace 1, 2♠ 2, 10♦ 10, J 11, Q 12, K 13). Used for captures
 * and for loose cards joining a raise or fold. An empty set trivially
 * partitions (zero groups).
 */
export function canPartition(cards: readonly Card[], target: number): boolean {
  if (!Number.isInteger(target) || target <= 0) return false;
  return canPartitionValues(cards.map(tableValue), target);
}

/**
 * Partition check for a card just played from hand (`played`) together with
 * loose table cards (`loose`): the played card counts by its hand value (ace
 * 14, 2♠ 15, 10♦ 16), while loose cards count by their table values. Used when
 * starting a build or adding a group at a build's existing value.
 */
export function canPartitionForBuild(played: Card, loose: readonly Card[], target: number): boolean {
  if (!Number.isInteger(target) || target <= 0) return false;
  return canPartitionValues([handValue(played), ...loose.map(tableValue)], target);
}

/**
 * Every distinct union of zero or more disjoint loose-card groups that each sum
 * to `target` using table values (ace 1, 2♠ 2, 10♦ 10, J 11, Q 12, K 13). Always
 * contains the empty union `[]`. With a `limit`, at most that many are returned,
 * best-first (highest-value groups first).
 */
export function unionCollections(
  cards: readonly Card[],
  target: number,
  limit: number = Infinity,
): Card[][] {
  if (!Number.isInteger(target) || target <= 0) return [[]];
  const max = Math.max(1, Math.floor(limit));
  const usable = cards.filter((c) => tableValue(c) <= target);
  const rawGroups = sumSubsetsIndexed(usable, target);
  const groups = sortIndexChoices(usable, rawGroups).map((idxs) => ({
    idxs,
    min: idxs[0],
  }));
  const results: Card[][] = [[]];
  if (results.length >= max) return results;
  const seen = new Set<string>(['']);
  const used = new Array<boolean>(usable.length).fill(false);
  const union: number[] = [];

  const rec = (fromMin: number) => {
    // Each collection of disjoint groups is visited once, in ascending order of
    // each group's lowest loose-card index. Groups are tried best-first, so a
    // capped search keeps the strongest options.
    for (const g of groups) {
      if (results.length >= max) return;
      if (g.min <= fromMin) continue;
      let free = true;
      for (const i of g.idxs) {
        if (used[i]) {
          free = false;
          break;
        }
      }
      if (!free) continue;
      for (const i of g.idxs) {
        used[i] = true;
        union.push(i);
      }
      union.sort((a, b) => a - b);
      const key = union.map((i) => usable[i].id).join(',');
      if (!seen.has(key)) {
        seen.add(key);
        results.push(union.map((i) => usable[i]));
      }
      if (results.length < max) rec(g.min);
      // Once the limit is reached we unwind immediately; local search state is
      // discarded, so no unmarking is needed on this path.
      if (results.length >= max) return;
      for (const i of g.idxs) {
        used[i] = false;
        union.splice(union.indexOf(i), 1);
      }
    }
  };
  rec(-1);
  return results;
}

/**
 * Loose-card selections that, together with `played`, form one or more groups
 * each summing to `target`. Used for starting a build and for adding groups at
 * a build's existing value: the played card counts by its hand value (ace 14,
 * 2♠ 15, 10♦ 16) and loose cards by their table values. Includes the empty
 * selection when the played card alone equals `target`. With a `limit`, returns
 * at most that many selections, best-first.
 */
export function collectionsWithPlayed(
  played: Card,
  loose: readonly Card[],
  target: number,
  limit: number = Infinity,
): Card[][] {
  const p = handValue(played);
  if (p > target) return [];
  const max = Math.max(1, Math.floor(limit));
  const lo = loose.filter((c) => tableValue(c) <= target);
  const results = new Map<string, Card[]>();
  const xChoices = sortIndexChoices(lo, sumSubsetsIndexed(lo, target - p));
  // X is the part of the played card's own group besides the played card.
  for (const xIdxs of xChoices) {
    if (results.size >= max) break;
    const xIndexSet = new Set(xIdxs);
    const xCards = xIdxs.map((i) => lo[i]);
    const rest = lo.filter((_, i) => !xIndexSet.has(i));
    const restLimit = Number.isFinite(max) ? Math.max(1, max - results.size) : Infinity;
    for (const r of unionCollections(rest, target, restLimit)) {
      const u = [...xCards, ...r];
      const key = u
        .map((c) => c.id)
        .sort()
        .join(',');
      if (!results.has(key)) {
        results.set(key, u);
        if (results.size >= max) break;
      }
    }
  }
  return [...results.values()];
}
