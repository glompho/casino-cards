import { describe, it, expect } from 'vitest';
import { createDeck } from './cards';
import type { Card } from './cards';
import type { Build, CoreState, Play, PlayerId, TableState } from './types';
import { generateLegalPlays, validatePlay } from './legal';
import { applyPlayCore } from './apply';

/* ------------------------------------------------------------------ */
/* Independent reference (written from the authoritative rules)         */
/* ------------------------------------------------------------------ */

/**
 * Value of a card played from hand or held to claim a build:
 * ace 14, 2♠ 15, 10♦ 16, other 2–10 pips, J 11, Q 12, K 13.
 */
function refHandValue(card: Card): number {
  if (card.rank === 1) return 14;
  if (card.rank === 2 && card.suit === 'S') return 15;
  if (card.rank === 10 && card.suit === 'D') return 16;
  return card.rank;
}

/** Value of a loose table card: ace 1, 2♠ 2, 10♦ 10, others by rank. */
function refTableValue(card: Card): number {
  return card.rank;
}

/**
 * Independent partition check over explicit values: can the values be split
 * into disjoint groups each summing to `target`? Empty input = zero groups.
 */
const partitionCache = new Map<string, boolean>();
function refPartitionValues(values: readonly number[], target: number): boolean {
  if (!Number.isInteger(target) || target <= 0) return false;
  if (values.length === 0) return true;
  if (values.some((v) => !Number.isInteger(v) || v <= 0)) return false;
  const sorted = [...values].sort((a, b) => a - b);
  const key = `${target}|${sorted.join(',')}`;
  const cached = partitionCache.get(key);
  if (cached !== undefined) return cached;
  if (sorted[sorted.length - 1] > target) {
    partitionCache.set(key, false);
    return false;
  }
  const total = sorted.reduce((a, b) => a + b, 0);
  if (total % target !== 0) {
    partitionCache.set(key, false);
    return false;
  }
  const n = sorted.length;
  const full = (1 << n) - 1;
  const sums = new Int32Array(1 << n);
  for (let mask = 1; mask <= full; mask++) {
    const lsb = mask & -mask;
    const idx = 31 - Math.clz32(lsb);
    sums[mask] = sums[mask ^ lsb] + sorted[idx];
  }
  const groupsByLowest: number[][] = Array.from({ length: n }, () => []);
  for (let mask = 1; mask <= full; mask++) {
    if (sums[mask] === target) {
      const lowIdx = 31 - Math.clz32(mask & -mask);
      groupsByLowest[lowIdx].push(mask);
    }
  }
  const memo = new Map<number, boolean>();
  const solve = (mask: number): boolean => {
    if (mask === 0) return true;
    const hit = memo.get(mask);
    if (hit !== undefined) return hit;
    const lowIdx = 31 - Math.clz32(mask & -mask);
    let ok = false;
    for (const g of groupsByLowest[lowIdx]) {
      if ((g & mask) === g && solve(mask ^ g)) {
        ok = true;
        break;
      }
    }
    memo.set(mask, ok);
    return ok;
  };
  const result = solve(full);
  partitionCache.set(key, result);
  return result;
}

/** Loose table cards always count by tableValue (ace 1, 2♠ 2, 10♦ 10). */
function refPartitionLoose(cards: readonly Card[], target: number): boolean {
  return refPartitionValues(cards.map(refTableValue), target);
}

/** Played card uses handValue; loose helpers use tableValue. */
function refPartitionPlayed(played: Card, loose: readonly Card[], target: number): boolean {
  return refPartitionValues([refHandValue(played), ...loose.map(refTableValue)], target);
}

function refKeepsReservations(
  handAfter: readonly Card[],
  buildsAfter: readonly Build[],
  player: PlayerId,
): boolean {
  const held = new Set<number>();
  for (const c of handAfter) held.add(refHandValue(c));
  for (const b of buildsAfter) {
    if (b.lastAddedBy === player && !held.has(b.value)) return false;
  }
  return true;
}

function allSubsets<T>(items: readonly T[]): T[][] {
  const out: T[][] = [[]];
  for (const item of items) {
    const n = out.length;
    for (let i = 0; i < n; i++) out.push([...out[i], item]);
  }
  return out;
}

/** Independent brute-force enumerator derived from the rules. */
function referenceLegalPlays(player: PlayerId, hand: readonly Card[], table: TableState): Play[] {
  const plays: Play[] = [];
  const looseSubsets = allSubsets(table.loose);
  const buildSubsets = allSubsets(table.builds);
  const ownsBuild = table.builds.some((b) => b.lastAddedBy === player);

  for (const card of hand) {
    const handAfter = hand.filter((c) => c.id !== card.id);
    const heldValues = new Set<number>();
    for (const c of handAfter) heldValues.add(refHandValue(c));

    const playedValue = refHandValue(card);

    // --- Captures -----------------------------------------------------
    // Played value = handValue; every loose card counts tableValue.
    for (const looseSel of looseSubsets) {
      if (!refPartitionLoose(looseSel, playedValue)) continue;
      for (const buildSel of buildSubsets) {
        if (looseSel.length === 0 && buildSel.length === 0) continue;
        if (buildSel.some((b) => b.value !== playedValue)) continue;
        const takenIds = new Set(buildSel.map((b) => b.id));
        const remaining = table.builds.filter((b) => !takenIds.has(b.id));
        if (!refKeepsReservations(handAfter, remaining, player)) continue;
        plays.push({
          cardId: card.id,
          action: {
            type: 'capture',
            loose: looseSel.map((c) => c.id),
            builds: buildSel.map((b) => b.id),
          },
        });
      }
    }

    // --- New builds ---------------------------------------------------
    // Partition values: [handValue(P), ...loose tableValues]. Value 2..16.
    // Reservation: handAfter must contain a card with handValue === value.
    for (const looseSel of looseSubsets) {
      if (looseSel.length === 0) continue;
      for (const value of heldValues) {
        if (value < 2 || value > 16) continue;
        if (!refPartitionPlayed(card, looseSel, value)) continue;
        const total =
          refHandValue(card) + looseSel.reduce((s, c) => s + refTableValue(c), 0);
        const newBuild: Build = {
          id: '__reference_new__',
          cards: [card, ...looseSel],
          value,
          multiple: total / value >= 2,
          lastAddedBy: player,
        };
        if (!refKeepsReservations(handAfter, [...table.builds, newBuild], player)) continue;
        plays.push({
          cardId: card.id,
          action: { type: 'build', loose: looseSel.map((c) => c.id), value },
        });
      }
    }

    // --- Add to existing builds --------------------------------------
    for (const target of table.builds) {
      // Case value === target.value: add one or more groups.
      for (const looseSel of looseSubsets) {
        if (!refPartitionPlayed(card, looseSel, target.value)) continue;
        const updated: Build = {
          ...target,
          cards: [...target.cards, card, ...looseSel],
          value: target.value,
          multiple: true,
          lastAddedBy: player,
        };
        const resulting = table.builds.map((b) => (b.id === target.id ? updated : b));
        if (!refKeepsReservations(handAfter, resulting, player)) continue;
        plays.push({
          cardId: card.id,
          action: {
            type: 'add',
            buildId: target.id,
            loose: looseSel.map((c) => c.id),
            value: target.value,
          },
        });
      }

      // Case value > target.value: raise a single opponent-owned build by
      // handValue(P). Own builds cannot be raised or folded in.
      if (!target.multiple && target.lastAddedBy !== player) {
        const newValue = target.value + playedValue;
        if (newValue > target.value && newValue <= 16) {
          const foldOptions: (Build | undefined)[] = [
            undefined,
            ...table.builds.filter(
              (b) =>
                b.id !== target.id &&
                b.lastAddedBy !== player &&
                !b.multiple &&
                b.value === newValue,
            ),
          ];
          for (const looseSel of looseSubsets) {
            if (!refPartitionLoose(looseSel, newValue)) continue;
            for (const folded of foldOptions) {
              const updated: Build = {
                ...target,
                cards: [...target.cards, card, ...looseSel, ...(folded ? folded.cards : [])],
                value: newValue,
                multiple: looseSel.length > 0 || folded !== undefined,
                lastAddedBy: player,
              };
              const resulting: Build[] = [];
              for (const b of table.builds) {
                if (b.id === target.id) resulting.push(updated);
                else if (folded && b.id === folded.id) continue;
                else resulting.push(b);
              }
              if (!refKeepsReservations(handAfter, resulting, player)) continue;
              plays.push({
                cardId: card.id,
                action: {
                  type: 'add',
                  buildId: target.id,
                  loose: looseSel.map((c) => c.id),
                  ...(folded ? { foldedBuildId: folded.id } : {}),
                  value: newValue,
                },
              });
            }
          }
        }
      }
    }

    // --- Trail --------------------------------------------------------
    if (!ownsBuild) {
      plays.push({ cardId: card.id, action: { type: 'trail' } });
    }
  }
  return plays;
}

/** Independent validation of an arbitrary play object. */
function referenceValidatePlay(
  player: PlayerId,
  hand: readonly Card[],
  table: TableState,
  play: Play,
): boolean {
  if (!play || typeof play !== 'object') return false;
  if (typeof play.cardId !== 'string') return false;
  const card = hand.find((c) => c.id === play.cardId);
  if (!card) return false;
  const handAfter = hand.filter((c) => c.id !== play.cardId);
  const a = play.action as unknown as Record<string, unknown>;
  if (!a || typeof a !== 'object') return false;

  switch (a.type) {
    case 'capture': {
      const rawLoose = a.loose;
      const rawBuilds = a.builds;
      if (!Array.isArray(rawLoose) || !Array.isArray(rawBuilds)) return false;
      if (new Set(rawLoose).size !== rawLoose.length) return false;
      if (new Set(rawBuilds).size !== rawBuilds.length) return false;
      if (rawLoose.length + rawBuilds.length === 0) return false;
      const looseCards: Card[] = [];
      for (const id of rawLoose) {
        if (typeof id !== 'string') return false;
        const c = table.loose.find((x) => x.id === id);
        if (!c) return false;
        looseCards.push(c);
      }
      const builds: Build[] = [];
      for (const id of rawBuilds) {
        if (typeof id !== 'string') return false;
        const b = table.builds.find((x) => x.id === id);
        if (!b) return false;
        builds.push(b);
      }
      const v = refHandValue(card);
      for (const b of builds) if (b.value !== v) return false;
      if (!refPartitionLoose(looseCards, v)) return false;
      const taken = new Set(rawBuilds as string[]);
      const remaining = table.builds.filter((b) => !taken.has(b.id));
      return refKeepsReservations(handAfter, remaining, player);
    }

    case 'build': {
      const rawLoose = a.loose;
      if (!Array.isArray(rawLoose) || rawLoose.length === 0) return false;
      if (new Set(rawLoose).size !== rawLoose.length) return false;
      const value = a.value;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 2 || value > 16) {
        return false;
      }
      const extra: Card[] = [];
      for (const id of rawLoose) {
        if (typeof id !== 'string') return false;
        const c = table.loose.find((x) => x.id === id);
        if (!c) return false;
        extra.push(c);
      }
      if (!refPartitionPlayed(card, extra, value)) return false;
      const total = refHandValue(card) + extra.reduce((s, c) => s + refTableValue(c), 0);
      const newBuild: Build = {
        id: '__reference_new__',
        cards: [card, ...extra],
        value,
        multiple: total / value >= 2,
        lastAddedBy: player,
      };
      return refKeepsReservations(handAfter, [...table.builds, newBuild], player);
    }

    case 'add': {
      if (typeof a.buildId !== 'string') return false;
      const target = table.builds.find((b) => b.id === a.buildId);
      if (!target) return false;
      const value = a.value;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 2 || value > 16) {
        return false;
      }
      const rawLoose = a.loose;
      if (!Array.isArray(rawLoose)) return false;
      if (new Set(rawLoose).size !== rawLoose.length) return false;
      const extra: Card[] = [];
      for (const id of rawLoose) {
        if (typeof id !== 'string') return false;
        const c = table.loose.find((x) => x.id === id);
        if (!c) return false;
        extra.push(c);
      }
      let folded: Build | undefined;
      if (a.foldedBuildId !== undefined) {
        if (typeof a.foldedBuildId !== 'string' || a.foldedBuildId === target.id) return false;
        folded = table.builds.find((b) => b.id === a.foldedBuildId);
        if (!folded) return false;
      }

      if (value === target.value) {
        if (folded) return false;
        if (!refPartitionPlayed(card, extra, target.value)) return false;
        const updated: Build = {
          ...target,
          cards: [...target.cards, card, ...extra],
          value: target.value,
          multiple: true,
          lastAddedBy: player,
        };
        const resulting = table.builds.map((b) => (b.id === target.id ? updated : b));
        return refKeepsReservations(handAfter, resulting, player);
      }

      if (value < target.value) return false;

      if (target.multiple) return false;
      // Only the opponent may raise a single build, and only non-own builds
      // may be folded into it.
      if (target.lastAddedBy === player) return false;
      const newValue = target.value + refHandValue(card);
      if (value !== newValue || newValue > 16) return false;
      if (extra.length > 0 && !refPartitionLoose(extra, newValue)) return false;
      if (folded && (folded.multiple || folded.value !== newValue || folded.lastAddedBy === player)) {
        return false;
      }
      const updated: Build = {
        ...target,
        cards: [...target.cards, card, ...extra, ...(folded ? folded.cards : [])],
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
      return refKeepsReservations(handAfter, resulting, player);
    }

    case 'trail': {
      return !table.builds.some((b) => b.lastAddedBy === player);
    }

    default:
      return false;
  }
}

function canonicalKey(play: Play): string {
  const a = play.action;
  switch (a.type) {
    case 'capture':
      return JSON.stringify(['capture', play.cardId, [...a.loose].sort(), [...a.builds].sort()]);
    case 'build':
      return JSON.stringify(['build', play.cardId, a.value, [...a.loose].sort()]);
    case 'add':
      return JSON.stringify([
        'add',
        play.cardId,
        a.buildId,
        a.value,
        [...a.loose].sort(),
        a.foldedBuildId ?? null,
      ]);
    case 'trail':
      return JSON.stringify(['trail', play.cardId]);
  }
}

/* ------------------------------------------------------------------ */
/* Deterministic RNG and random positions                               */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledDeck(rand: () => number): Card[] {
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

interface Position {
  player: PlayerId;
  hand: Card[];
  table: TableState;
}

function randomPosition(rand: () => number, index: number): Position {
  let deck = shuffledDeck(rand);
  const mode = index % 4;
  if (mode === 1) {
    // Low/ace-heavy order (same 52 distinct cards).
    const lowBucket = (c: Card): number => (c.rank <= 4 ? 0 : c.rank <= 7 ? 1 : c.rank <= 10 ? 2 : 3);
    deck = [...deck].sort((a, b) => lowBucket(a) - lowBucket(b));
  } else if (mode === 2) {
    // Ace/face-heavy order (same 52 distinct cards).
    const highBucket = (c: Card): number =>
      c.rank === 1 || c.rank >= 11 ? 0 : c.rank >= 8 ? 1 : c.rank >= 5 ? 2 : 3;
    deck = [...deck].sort((a, b) => highBucket(a) - highBucket(b));
  } else if (mode === 3) {
    // Special-card-heavy order: aces, 2♠, 10♦ first, then faces.
    const specialBucket = (c: Card): number => {
      const special =
        c.rank === 1 || (c.rank === 2 && c.suit === 'S') || (c.rank === 10 && c.suit === 'D');
      if (special) return 0;
      if (c.rank >= 11) return 1;
      if (c.rank >= 8) return 2;
      return 3;
    };
    deck = [...deck].sort((a, b) => specialBucket(a) - specialBucket(b));
  }
  let pos = 0;
  const take = (): Card => deck[pos++];

  const player: PlayerId = rand() < 0.5 ? '0' : '1';
  const handSize = 1 + Math.floor(rand() * 4);
  const hand: Card[] = [];
  for (let i = 0; i < handSize; i++) hand.push(take());

  // Loose set 0..8, weighted towards small/medium tables but covering all sizes.
  const looseRoll = rand();
  const looseSize =
    looseRoll < 0.45
      ? Math.floor(rand() * 4)
      : looseRoll < 0.8
        ? 4 + Math.floor(rand() * 3)
        : Math.floor(rand() * 9);
  const loose: Card[] = [];
  for (let i = 0; i < looseSize; i++) loose.push(take());

  const buildCount = Math.floor(rand() * 4);
  const builds: Build[] = [];
  for (let i = 0; i < buildCount; i++) {
    const cardCount = 1 + Math.floor(rand() * 3);
    const cards: Card[] = [];
    for (let k = 0; k < cardCount; k++) cards.push(take());
    builds.push({
      id: `b${index}_${i}`,
      cards,
      value: 2 + Math.floor(rand() * 15), // 2..16 inclusive
      multiple: rand() < 0.35,
      lastAddedBy: rand() < 0.5 ? '0' : '1',
    });
  }
  return { player, hand, table: { loose, builds } };
}

function makeCore(position: Position): CoreState {
  const { player, hand, table } = position;
  const other: PlayerId = player === '0' ? '1' : '0';
  return {
    hands: { [player]: hand, [other]: [] } as Record<PlayerId, Card[]>,
    table: {
      loose: table.loose.map((c) => ({ ...c })),
      builds: table.builds.map((b) => ({ ...b, cards: b.cards.map((c) => ({ ...c })) })),
    },
    captured: { '0': [], '1': [] } as Record<PlayerId, Card[]>,
    sweeps: { '0': 0, '1': 0 } as Record<PlayerId, number>,
    lastCapturer: null,
    nextBuildSeq: 100,
  };
}

interface Failure {
  kind: string;
  detail: string;
}

/* ------------------------------------------------------------------ */
/* Exhaustive randomized audit                                          */
/* ------------------------------------------------------------------ */

describe('exhaustive audit of generateLegalPlays / validatePlay', () => {
  it('matches the independent reference over thousands of random positions', () => {
    const started = Date.now();
    const rand = mulberry32(0xc0ffee);
    const positionsCount = 10000;
    const failures: Failure[] = [];
    const record = (kind: string, detail: string) => {
      if (failures.length < 50) failures.push({ kind, detail });
    };

    let totalGenerated = 0;
    let totalReference = 0;
    let totalApplied = 0;
    let totalTamperChecks = 0;
    let totalCaptures = 0;
    let totalBuilds = 0;
    let totalAdds = 0;
    let totalTrails = 0;

    for (let index = 0; index < positionsCount; index++) {
      const position = randomPosition(rand, index);
      const { player, hand, table } = position;
      const ownsBuild = table.builds.some((b) => b.lastAddedBy === player);

      let generated: Play[];
      let reference: Play[];
      try {
        generated = generateLegalPlays(player, hand, table);
      } catch (err) {
        record('generate threw', `position ${index}: ${String(err)} :: ${JSON.stringify(position)}`);
        continue;
      }
      try {
        reference = referenceLegalPlays(player, hand, table);
      } catch (err) {
        record('reference threw', `position ${index}: ${String(err)} :: ${JSON.stringify(position)}`);
        continue;
      }
      totalGenerated += generated.length;
      totalReference += reference.length;

      const genMap = new Map<string, Play>();
      for (const play of generated) {
        const key = canonicalKey(play);
        if (genMap.has(key)) {
          record('duplicate generated play', `position ${index}: ${key} :: ${JSON.stringify(position)}`);
        }
        genMap.set(key, play);
        if (play.action.type === 'capture') totalCaptures++;
        else if (play.action.type === 'build') totalBuilds++;
        else if (play.action.type === 'add') totalAdds++;
        else totalTrails++;

        if (!validatePlay(player, hand, table, play)) {
          record(
            'generated play fails validatePlay',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(position)}`,
          );
        }
        if (!referenceValidatePlay(player, hand, table, play)) {
          record(
            'generated play fails referenceValidate',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(position)}`,
          );
        }
      }

      const refMap = new Map<string, Play>();
      for (const play of reference) {
        const key = canonicalKey(play);
        if (refMap.has(key)) {
          record('duplicate reference play', `position ${index}: ${key} :: ${JSON.stringify(position)}`);
        }
        refMap.set(key, play);
        if (!validatePlay(player, hand, table, play)) {
          record(
            'reference play rejected by validatePlay (missing legal play)',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(position)}`,
          );
        }
        if (!referenceValidatePlay(player, hand, table, play)) {
          record(
            'reference play fails own referenceValidate',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(position)}`,
          );
        }
      }

      for (const [key, play] of genMap) {
        if (!refMap.has(key)) {
          record(
            'generated play not in reference (engine extra or reference missing)',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(position)}`,
          );
        }
      }
      for (const [key, play] of refMap) {
        if (!genMap.has(key)) {
          record(
            'reference play missing from generated (engine missed)',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(position)}`,
          );
        }
      }

      // Apply every generated play; check purity and reservation invariant.
      for (const play of generated) {
        const core = makeCore(position);
        const before = JSON.stringify(core);
        let result: ReturnType<typeof applyPlayCore>;
        try {
          result = applyPlayCore(core, player, play);
        } catch (err) {
          record(
            'applyPlayCore threw on generated play',
            `position ${index}: ${JSON.stringify(play)} :: ${String(err)} :: ${JSON.stringify(position)}`,
          );
          continue;
        }
        totalApplied++;
        if (JSON.stringify(core) !== before) {
          record(
            'applyPlayCore mutated input',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(position)}`,
          );
        }
        if (!refKeepsReservations(result.core.hands[player], result.core.table.builds, player)) {
          record(
            'reservation invariant violated after apply',
            `position ${index}: ${JSON.stringify(play)} :: ${JSON.stringify(result.core)} :: ${JSON.stringify(position)}`,
          );
        }
      }

      // Tamper / consistency checks against referenceValidate.
      const checkCandidate = (label: string, candidate: Play, mustReject = false) => {
        totalTamperChecks++;
        let actual: boolean;
        try {
          actual = validatePlay(player, hand, table, candidate);
        } catch (err) {
          record('validatePlay threw on tamper', `${label}: ${String(err)} :: ${JSON.stringify(position)}`);
          return;
        }
        const expected = referenceValidatePlay(player, hand, table, candidate);
        if (actual !== expected) {
          record(
            `tamper mismatch engine=${actual} expected=${expected}`,
            `${label}: ${JSON.stringify(candidate)} :: ${JSON.stringify(position)}`,
          );
        }
        if (mustReject && actual) {
          record(
            'invalid tamper unexpectedly accepted',
            `${label}: ${JSON.stringify(candidate)} :: ${JSON.stringify(position)}`,
          );
        }
      };

      const looseIds = table.loose.map((c) => c.id);
      const buildIds = table.builds.map((b) => b.id);

      for (const play of generated) {
        const a = play.action;

        checkCandidate('swap cardId to absent card', { ...play, cardId: '__not_in_hand__' }, true);
        if (hand.length > 1) {
          const otherCard = hand.find((c) => c.id !== play.cardId);
          if (otherCard) {
            checkCandidate('swap cardId to another hand card', { ...play, cardId: otherCard.id });
          }
        }

        if (a.type === 'capture') {
          if (a.loose.length > 0) {
            checkCandidate(
              'duplicate capture loose id',
              { cardId: play.cardId, action: { ...a, loose: [...a.loose, a.loose[0]] } },
              true,
            );
            checkCandidate('drop loose from capture', {
              cardId: play.cardId,
              action: { ...a, loose: a.loose.slice(1) },
            });
            const extraLoose = looseIds.find((id) => !a.loose.includes(id));
            if (extraLoose) {
              checkCandidate('append loose to capture', {
                cardId: play.cardId,
                action: { ...a, loose: [...a.loose, extraLoose] },
              });
            }
          }
          if (a.builds.length > 0) {
            checkCandidate(
              'duplicate capture build id',
              { cardId: play.cardId, action: { ...a, builds: [...a.builds, a.builds[0]] } },
              true,
            );
            checkCandidate('drop build from capture', {
              cardId: play.cardId,
              action: { ...a, builds: a.builds.slice(1) },
            });
            const extraBuild = buildIds.find((id) => !a.builds.includes(id));
            if (extraBuild) {
              checkCandidate('append build to capture', {
                cardId: play.cardId,
                action: { ...a, builds: [...a.builds, extraBuild] },
              });
            }
          }
          checkCandidate('capture -> trail', { cardId: play.cardId, action: { type: 'trail' } }, ownsBuild);
        } else if (a.type === 'build') {
          checkCandidate(
            'duplicate build loose id',
            { cardId: play.cardId, action: { ...a, loose: [...a.loose, a.loose[0]] } },
            true,
          );
          checkCandidate('drop loose from build', {
            cardId: play.cardId,
            action: { ...a, loose: a.loose.slice(1) },
          });
          const extraLoose = looseIds.find((id) => !a.loose.includes(id));
          if (extraLoose) {
            checkCandidate('append loose to build', {
              cardId: play.cardId,
              action: { ...a, loose: [...a.loose, extraLoose] },
            });
          }
          for (const badValue of [
            ...new Set([0, 1, 1.5, 2, 14, 15, 16, 17, a.value - 1, a.value + 1]),
          ]) {
            checkCandidate(`build value ${badValue}`, {
              cardId: play.cardId,
              action: { ...a, value: badValue },
            });
          }
          checkCandidate('build -> trail', { cardId: play.cardId, action: { type: 'trail' } }, ownsBuild);
        } else if (a.type === 'add') {
          if (a.loose.length > 0) {
            checkCandidate(
              'duplicate add loose id',
              { cardId: play.cardId, action: { ...a, loose: [...a.loose, a.loose[0]] } },
              true,
            );
            checkCandidate('drop loose from add', {
              cardId: play.cardId,
              action: { ...a, loose: a.loose.slice(1) },
            });
            const extraLoose = looseIds.find((id) => !a.loose.includes(id));
            if (extraLoose) {
              checkCandidate('append loose to add', {
                cardId: play.cardId,
                action: { ...a, loose: [...a.loose, extraLoose] },
              });
            }
          }
          checkCandidate(
            'add target = folded build',
            { cardId: play.cardId, action: { ...a, foldedBuildId: a.buildId } },
            true,
          );
          checkCandidate(
            'add folded nonexistent',
            { cardId: play.cardId, action: { ...a, foldedBuildId: '__missing_build__' } },
            true,
          );
          if (a.foldedBuildId !== undefined) {
            checkCandidate('add remove folded', {
              cardId: play.cardId,
              action: { ...a, foldedBuildId: undefined },
            });
          }
          for (const badValue of [
            ...new Set([0, 1, 1.5, 2, 14, 15, 16, 17, a.value - 1, a.value + 1]),
          ]) {
            checkCandidate(`add value ${badValue}`, {
              cardId: play.cardId,
              action: { ...a, value: badValue },
            });
          }
          for (const other of table.builds) {
            if (other.id === a.buildId) continue;
            checkCandidate(`add fold ${other.id}`, {
              cardId: play.cardId,
              action: { ...a, foldedBuildId: other.id },
            });
          }
          checkCandidate('add -> trail', { cardId: play.cardId, action: { type: 'trail' } }, ownsBuild);
        } else {
          for (const looseId of looseIds.slice(0, 2)) {
            checkCandidate('trail -> capture loose', {
              cardId: play.cardId,
              action: { type: 'capture', loose: [looseId], builds: [] },
            });
          }
          for (const buildId of buildIds.slice(0, 2)) {
            checkCandidate('trail -> capture build', {
              cardId: play.cardId,
              action: { type: 'capture', loose: [], builds: [buildId] },
            });
          }
          if (looseIds.length > 0) {
            checkCandidate('trail -> build with first loose value 2', {
              cardId: play.cardId,
              action: { type: 'build', loose: [looseIds[0]], value: 2 },
            });
          }
        }
      }

      // Deterministic probes for arbitrary candidate shapes.
      for (const card of hand.slice(0, 2)) {
        if (looseIds.length > 0) {
          checkCandidate('probe capture single loose', {
            cardId: card.id,
            action: { type: 'capture', loose: [looseIds[0]], builds: [] },
          });
          if (buildIds.length > 0) {
            checkCandidate('probe capture loose + first build', {
              cardId: card.id,
              action: { type: 'capture', loose: [looseIds[0]], builds: [buildIds[0]] },
            });
          }
          for (const value of [1, 2, 5, 14, 15, 16]) {
            checkCandidate(`probe build first loose value ${value}`, {
              cardId: card.id,
              action: { type: 'build', loose: [looseIds[0]], value },
            });
          }
          checkCandidate('probe build empty loose', {
            cardId: card.id,
            action: { type: 'build', loose: [], value: 2 },
          });
        }
        if (buildIds.length > 0) {
          const target = table.builds[0];
          checkCandidate('probe capture first build only', {
            cardId: card.id,
            action: { type: 'capture', loose: [], builds: [target.id] },
          });
          checkCandidate('probe add same value', {
            cardId: card.id,
            action: { type: 'add', buildId: target.id, loose: [], value: target.value },
          });
          checkCandidate('probe add raise contiguous', {
            cardId: card.id,
            action: {
              type: 'add',
              buildId: target.id,
              loose: [],
              value: target.value + refHandValue(card),
            },
          });
          if (table.builds.length > 1) {
            checkCandidate('probe add raise fold other', {
              cardId: card.id,
              action: {
                type: 'add',
                buildId: target.id,
                loose: [],
                foldedBuildId: table.builds[1].id,
                value: target.value + refHandValue(card),
              },
            });
          }
        }
        checkCandidate('probe trail', { cardId: card.id, action: { type: 'trail' } }, ownsBuild);
      }

      // Random valid-shaped candidate plays per position (seeded).
      for (let rc = 0; rc < 4; rc++) {
        const card = hand[Math.floor(rand() * hand.length)];
        const looseSel = table.loose.filter(() => rand() < 0.4).map((c) => c.id);
        const buildSel = table.builds.filter(() => rand() < 0.4).map((b) => b.id);
        const kind = Math.floor(rand() * 4);
        if (kind === 0) {
          checkCandidate('random capture', {
            cardId: card.id,
            action: { type: 'capture', loose: looseSel, builds: buildSel },
          });
        } else if (kind === 1) {
          checkCandidate('random build', {
            cardId: card.id,
            action: { type: 'build', loose: looseSel, value: 1 + Math.floor(rand() * 17) },
          });
        } else if (kind === 2) {
          if (table.builds.length === 0) continue;
          const target = table.builds[Math.floor(rand() * table.builds.length)];
          const folded =
            table.builds.length > 1 && rand() < 0.4
              ? table.builds[Math.floor(rand() * table.builds.length)].id
              : undefined;
          checkCandidate('random add', {
            cardId: card.id,
            action: {
              type: 'add',
              buildId: target.id,
              loose: looseSel,
              ...(folded !== undefined ? { foldedBuildId: folded } : {}),
              value: 1 + Math.floor(rand() * 17),
            },
          });
        } else {
          checkCandidate('random trail', { cardId: card.id, action: { type: 'trail' } }, ownsBuild);
        }
      }
    }

    const elapsed = Date.now() - started;
    // eslint-disable-next-line no-console
    console.log(
      `audit: positions=${positionsCount} generated=${totalGenerated} reference=${totalReference} applied=${totalApplied} tamperChecks=${totalTamperChecks} captures=${totalCaptures} builds=${totalBuilds} adds=${totalAdds} trails=${totalTrails} failures=${failures.length} ms=${elapsed}`,
    );
    if (failures.length > 0) {
      const lines = failures.slice(0, 15).map((f, i) => `#${i + 1} [${f.kind}] ${f.detail}`);
      expect(lines, `${failures.length} failure(s); first ${Math.min(15, failures.length)} shown`).toEqual([]);
    }
    expect(failures).toEqual([]);
    expect(totalApplied).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(60000);
  }, 120000);

  /* ------------------------------------------------------------------ */
  /* Targeted edge-case and tamper scenarios                              */
  /* ------------------------------------------------------------------ */

  it('rejects targeted invalid mutations and accepts valid edge cases', () => {
    const card = (id: string): Card => {
      const found = createDeck().find((c) => c.id === id);
      if (!found) throw new Error(`no card ${id}`);
      return found;
    };
    const build = (
      id: string,
      cards: Card[],
      value: number,
      multiple: boolean,
      lastAddedBy: PlayerId,
    ): Build => ({ id, cards, value, multiple, lastAddedBy });

    const check = (
      label: string,
      player: PlayerId,
      hand: Card[],
      table: TableState,
      play: Play,
      expected: boolean,
    ) => {
      const ref = referenceValidatePlay(player, hand, table, play);
      expect(ref, `${label}: independent reference expected ${expected}, got ${ref}`).toBe(expected);
      const actual = validatePlay(player, hand, table, play);
      expect(actual, `${label}: engine=${actual}, expected=${expected}`).toBe(expected);
    };

    const assertPosition = (
      label: string,
      player: PlayerId,
      hand: Card[],
      table: TableState,
    ) => {
      const generated = generateLegalPlays(player, hand, table);
      const reference = referenceLegalPlays(player, hand, table);
      const genKeys = generated.map(canonicalKey).sort();
      const refKeys = reference.map(canonicalKey).sort();
      expect(new Set(genKeys).size, `${label}: duplicate generated keys`).toBe(genKeys.length);
      expect(genKeys, `${label}: generated vs reference`).toEqual(refKeys);
      for (const play of [...generated, ...reference]) {
        expect(validatePlay(player, hand, table, play), `${label}: validate ${JSON.stringify(play)}`).toBe(
          true,
        );
        expect(
          referenceValidatePlay(player, hand, table, play),
          `${label}: refValidate ${JSON.stringify(play)}`,
        ).toBe(true);
      }
      return generated;
    };

    // --- Trail / ownership basics -------------------------------------
    {
      const table: TableState = {
        loose: [],
        builds: [build('b0', [card('KS'), card('AC')], 16, false, '0')],
      };
      check(
        'trail while owning a build',
        '0',
        [card('4H')],
        table,
        { cardId: '4H', action: { type: 'trail' } },
        false,
      );
      check(
        'trail when opponent owns the build',
        '0',
        [card('4H')],
        { loose: [], builds: [build('b0', [card('KS'), card('AC')], 16, false, '1')] },
        { cardId: '4H', action: { type: 'trail' } },
        true,
      );
    }

    // --- Capture: played ace (14), table values only, no ace match -----
    {
      const loose = [
        card('AS'),
        card('KD'),
        card('AC'),
        card('QD'),
        card('2S'),
        card('KS'),
        card('10D'),
        card('4H'),
      ];
      const hand = [card('AH')];
      const table: TableState = { loose, builds: [] };
      const capture = (looseIds: string[]): Play => ({
        cardId: 'AH',
        action: { type: 'capture', loose: looseIds, builds: [] },
      });
      check('ace cannot capture lone table ace (1)', '0', hand, table, capture(['AS']), false);
      check('ace cannot capture two table aces together', '0', hand, table, capture(['AS', 'AC']), false);
      check('ace cannot capture A+K+A (total 15)', '0', hand, table, capture(['AS', 'KD', 'AC']), false);
      check('ace captures K + A = 14 (13+1)', '0', hand, table, capture(['AS', 'KD']), true);
      check('ace captures Q + table 2S = 14 (12+2)', '0', hand, table, capture(['QD', '2S']), true);
      check('ace captures table 10D + 4 = 14 (10+4)', '0', hand, table, capture(['10D', '4H']), true);
      check('lone king is not 14', '0', hand, table, capture(['KS']), false);
      check('lone table 10D is only 10', '0', hand, table, capture(['10D']), false);
      check(
        'ace captures three separate 14-groups at once',
        '0',
        hand,
        table,
        capture(['AS', 'KD', 'QD', '2S', '10D', '4H']),
        true,
      );
      check(
        'ace captures all loose cards (4 groups of 14)',
        '0',
        hand,
        table,
        capture(['AS', 'KD', 'AC', 'QD', '2S', 'KS', '10D', '4H']),
        true,
      );
      assertPosition('ace capture enumeration', '0', hand, table);

      const groupTable: TableState = {
        loose: [card('7H'), card('7D'), card('9S'), card('4S'), card('AC'), card('3H')],
        builds: [],
      };
      const groupCapture = (looseIds: string[]): Play => ({
        cardId: 'AH',
        action: { type: 'capture', loose: looseIds, builds: [] },
      });
      check('ace captures 7+7=14', '0', [card('AH')], groupTable, groupCapture(['7H', '7D']), true);
      check(
        'ace captures 9+4+1=14',
        '0',
        [card('AH')],
        groupTable,
        groupCapture(['9S', '4S', 'AC']),
        true,
      );
      check(
        'ace captures 7+7 and 9+4+1 together',
        '0',
        [card('AH')],
        groupTable,
        groupCapture(['7H', '7D', '9S', '4S', 'AC']),
        true,
      );
      check('ace cannot take lone table ace here', '0', [card('AH')], groupTable, groupCapture(['AC']), false);
      check('ace cannot take 9+4 alone (13)', '0', [card('AH')], groupTable, groupCapture(['9S', '4S']), false);
    }

    // --- Capture: played 2S (15) and 10D (16) ---------------------------
    {
      const table: TableState = {
        loose: [
          card('KS'),
          card('2H'),
          card('QD'),
          card('3C'),
          card('AC'),
          card('AD'),
          card('10D'),
          card('5H'),
        ],
        builds: [],
      };
      const hand = [card('2S')];
      const cap = (looseIds: string[]): Play => ({
        cardId: '2S',
        action: { type: 'capture', loose: looseIds, builds: [] },
      });
      check('played 2S captures K+2=15', '0', hand, table, cap(['KS', '2H']), true);
      check('played 2S captures Q+3=15', '0', hand, table, cap(['QD', '3C']), true);
      check('played 2S captures K+A+A=15', '0', hand, table, cap(['KS', 'AC', 'AD']), true);
      check('played 2S captures table 10D+5=15 (10+5)', '0', hand, table, cap(['10D', '5H']), true);
      check(
        'played 2S captures two 15-groups at once',
        '0',
        hand,
        table,
        cap(['KS', '2H', 'QD', '3C']),
        true,
      );
      check('played 2S cannot capture lone Q (12)', '0', hand, table, cap(['QD']), false);
      check('played 2S cannot capture Q+2=14', '0', hand, table, cap(['QD', '2H']), false);
      check('played 2S cannot capture lone table ace', '0', hand, table, cap(['AC']), false);
      assertPosition('2S capture enumeration', '0', hand, table);

      const table2: TableState = {
        loose: [card('9S'), card('6D'), card('8H'), card('7C')],
        builds: [],
      };
      check('played 2S captures 9+6=15', '0', [card('2S')], table2, cap(['9S', '6D']), true);
      check('played 2S captures 8+7=15', '0', [card('2S')], table2, cap(['8H', '7C']), true);
      check(
        'played 2S captures 9+6 and 8+7 together',
        '0',
        [card('2S')],
        table2,
        cap(['9S', '6D', '8H', '7C']),
        true,
      );
    }

    {
      const table: TableState = {
        loose: [
          card('KS'),
          card('3H'),
          card('QD'),
          card('4C'),
          card('JH'),
          card('5D'),
          card('AC'),
          card('2S'),
        ],
        builds: [],
      };
      const hand = [card('10D')];
      const cap = (looseIds: string[]): Play => ({
        cardId: '10D',
        action: { type: 'capture', loose: looseIds, builds: [] },
      });
      check('played 10D captures K+3=16', '0', hand, table, cap(['KS', '3H']), true);
      check('played 10D captures Q+4=16', '0', hand, table, cap(['QD', '4C']), true);
      check('played 10D captures J+5=16', '0', hand, table, cap(['JH', '5D']), true);
      check('played 10D captures K+A+table2S=16 (13+1+2)', '0', hand, table, cap(['KS', 'AC', '2S']), true);
      check(
        'played 10D captures two 16-groups at once',
        '0',
        hand,
        table,
        cap(['KS', '3H', 'QD', '4C']),
        true,
      );
      check('played 10D cannot capture lone K (13)', '0', hand, table, cap(['KS']), false);
      check('played 10D cannot capture Q+3=15', '0', hand, table, cap(['QD', '3H']), false);
      check('played 10D cannot capture K+table2S=15', '0', hand, table, cap(['KS', '2S']), false);
      assertPosition('10D capture enumeration', '0', hand, table);

      const table2: TableState = {
        loose: [card('10S'), card('6H'), card('9S'), card('7D'), card('8H'), card('8C')],
        builds: [],
      };
      check('played 10D captures 10+6=16', '0', [card('10D')], table2, cap(['10S', '6H']), true);
      check('played 10D captures 9+7=16', '0', [card('10D')], table2, cap(['9S', '7D']), true);
      check('played 10D captures 8+8=16', '0', [card('10D')], table2, cap(['8H', '8C']), true);
      check(
        'played 10D captures all three 16-groups at once',
        '0',
        [card('10D')],
        table2,
        cap(['10S', '6H', '9S', '7D', '8H', '8C']),
        true,
      );
    }

    // --- Capture: ordinary face / pip played values still work ---------
    {
      const table: TableState = {
        loose: [card('KS'), card('QD'), card('AC'), card('10S'), card('3C'), card('2S')],
        builds: [],
      };
      const hand = [card('KH')];
      const capture = (looseIds: string[]): Play => ({
        cardId: 'KH',
        action: { type: 'capture', loose: looseIds, builds: [] },
      });
      check('K captures lone K', '0', hand, table, capture(['KS']), true);
      check('K captures Q + A = 13', '0', hand, table, capture(['QD', 'AC']), true);
      check('K captures 10 + 3 = 13', '0', hand, table, capture(['10S', '3C']), true);
      check('K cannot capture Q alone', '0', hand, table, capture(['QD']), false);
      check('K cannot capture lone ace (1)', '0', hand, table, capture(['AC']), false);
      check('K cannot capture table 2S alone (2)', '0', hand, table, capture(['2S']), false);
      // Q (12) captures table 10 + table 2S (10+2=12, 2S is worth 2 on table).
      check(
        'Q captures 10 + table 2S = 12',
        '0',
        [card('QH')],
        table,
        { cardId: 'QH', action: { type: 'capture', loose: ['10S', '2S'], builds: [] } },
        true,
      );
      const jTable: TableState = { loose: [card('10S'), card('AS'), card('KD')], builds: [] };
      check(
        'J captures 10 + A = 11',
        '0',
        [card('JH')],
        jTable,
        { cardId: 'JH', action: { type: 'capture', loose: ['10S', 'AS'], builds: [] } },
        true,
      );
      check(
        'J cannot capture lone K',
        '0',
        [card('JH')],
        jTable,
        { cardId: 'JH', action: { type: 'capture', loose: ['KD'], builds: [] } },
        false,
      );
    }

    // --- Builds: played card uses handValue; loose uses tableValue -----
    // Played ace counts 14, NOT 1.
    check(
      'played ace + loose 4 is NOT a 5-build (14+4=18)',
      '0',
      [card('AS'), card('2S')],
      { loose: [card('4H')], builds: [] },
      { cardId: 'AS', action: { type: 'build', loose: ['4H'], value: 5 } },
      false,
    );
    check(
      'played ace + loose ace -> single 15-build holding 2S',
      '0',
      [card('AS'), card('2S')],
      { loose: [card('AC')], builds: [] },
      { cardId: 'AS', action: { type: 'build', loose: ['AC'], value: 15 } },
      true,
    );
    check(
      'played ace + loose ace -> 15-build unreserved without 2S',
      '0',
      [card('AS'), card('KD')],
      { loose: [card('AC')], builds: [] },
      { cardId: 'AS', action: { type: 'build', loose: ['AC'], value: 15 } },
      false,
    );
    check(
      'played ace + loose 14-group -> multiple 14-build holding another ace',
      '0',
      [card('AS'), card('AD')],
      { loose: [card('KH'), card('AC')], builds: [] },
      { cardId: 'AS', action: { type: 'build', loose: ['KH', 'AC'], value: 14 } },
      true,
    );
    check(
      'played ace + loose 14-group -> 14-build unreserved without another ace',
      '0',
      [card('AS'), card('KS')],
      { loose: [card('KH'), card('AC')], builds: [] },
      { cardId: 'AS', action: { type: 'build', loose: ['KH', 'AC'], value: 14 } },
      false,
    );
    check(
      'played ace + loose 2 -> single 16-build holding 10D',
      '0',
      [card('AS'), card('10D')],
      { loose: [card('2H')], builds: [] },
      { cardId: 'AS', action: { type: 'build', loose: ['2H'], value: 16 } },
      true,
    );
    check(
      'played ace + loose 2 -> 16-build unreserved without 10D',
      '0',
      [card('AS'), card('2S')],
      { loose: [card('2H')], builds: [] },
      { cardId: 'AS', action: { type: 'build', loose: ['2H'], value: 16 } },
      false,
    );
    check(
      'played 2S + loose ace -> single 16-build holding 10D',
      '0',
      [card('2S'), card('10D')],
      { loose: [card('AC')], builds: [] },
      { cardId: '2S', action: { type: 'build', loose: ['AC'], value: 16 } },
      true,
    );
    check(
      'played 2S + multi-group loose -> multiple 16-build holding 10D',
      '0',
      [card('2S'), card('10D')],
      { loose: [card('AC'), card('KH'), card('3H')], builds: [] },
      { cardId: '2S', action: { type: 'build', loose: ['AC', 'KH', '3H'], value: 16 } },
      true,
    );
    check(
      'played 10D cannot create a build (would need another 10D to reserve)',
      '0',
      [card('10D'), card('AS')],
      { loose: [card('KH'), card('3H')], builds: [] },
      { cardId: '10D', action: { type: 'build', loose: ['KH', '3H'], value: 16 } },
      false,
    );
    check(
      'played K + loose 2 -> single 15-build holding 2S',
      '0',
      [card('KH'), card('2S')],
      { loose: [card('2H')], builds: [] },
      { cardId: 'KH', action: { type: 'build', loose: ['2H'], value: 15 } },
      true,
    );
    check(
      'played K + loose 2 -> 15-build unreserved without 2S',
      '0',
      [card('KH'), card('10D')],
      { loose: [card('2H')], builds: [] },
      { cardId: 'KH', action: { type: 'build', loose: ['2H'], value: 15 } },
      false,
    );
    check(
      'played K + loose 3 -> single 16-build holding 10D',
      '0',
      [card('KH'), card('10D')],
      { loose: [card('3H')], builds: [] },
      { cardId: 'KH', action: { type: 'build', loose: ['3H'], value: 16 } },
      true,
    );
    check(
      'played K + loose ace -> single 14-build holding an ace',
      '0',
      [card('KH'), card('AS')],
      { loose: [card('AH')], builds: [] },
      { cardId: 'KH', action: { type: 'build', loose: ['AH'], value: 14 } },
      true,
    );
    check(
      'played K + loose ace -> 14-build unreserved without an ace',
      '0',
      [card('KH'), card('KS')],
      { loose: [card('AH')], builds: [] },
      { cardId: 'KH', action: { type: 'build', loose: ['AH'], value: 14 } },
      false,
    );
    check(
      'face card build J + loose ace tableValue1 -> value 12',
      '0',
      [card('JH'), card('QS')],
      { loose: [card('AH')], builds: [] },
      { cardId: 'JH', action: { type: 'build', loose: ['AH'], value: 12 } },
      true,
    );
    check(
      'loose table 2S counts 2 in a build (3 + 2 = 5)',
      '0',
      [card('3H'), card('5D')],
      { loose: [card('2S')], builds: [] },
      { cardId: '3H', action: { type: 'build', loose: ['2S'], value: 5 } },
      true,
    );
    check(
      'loose table 10D counts 10 in a build (2 + 10 = 12)',
      '0',
      [card('2H'), card('QS')],
      { loose: [card('10D')], builds: [] },
      { cardId: '2H', action: { type: 'build', loose: ['10D'], value: 12 } },
      true,
    );
    check(
      'build value 1 rejected',
      '0',
      [card('2H'), card('AS')],
      { loose: [card('AD')], builds: [] },
      { cardId: '2H', action: { type: 'build', loose: ['AD'], value: 1 } },
      false,
    );
    check(
      'build value 17 rejected',
      '0',
      [card('2H'), card('10D')],
      { loose: [card('3H'), card('KH')], builds: [] },
      { cardId: '2H', action: { type: 'build', loose: ['3H', 'KH'], value: 17 } },
      false,
    );

    // --- 5.2 adds: played card handValue, loose tableValue --------------
    {
      const handAce = [card('AS'), card('AD')];
      check(
        'played ace alone adds a 14-group to a 14-build',
        '0',
        handAce,
        { loose: [], builds: [build('t14', [card('KC'), card('AC')], 14, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't14', loose: [], value: 14 } },
        true,
      );
      check(
        'played ace alone to 14-build unreserved without another ace',
        '0',
        [card('AS'), card('KS')],
        { loose: [], builds: [build('t14', [card('KC'), card('AC')], 14, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't14', loose: [], value: 14 } },
        false,
      );
      check(
        'played ace cannot add to a 13-build',
        '0',
        handAce,
        { loose: [], builds: [build('t13', [card('KC')], 13, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't13', loose: [], value: 13 } },
        false,
      );
      check(
        'played ace + loose 4 is NOT a 5-group add (14+4=18)',
        '0',
        [card('AS'), card('AD'), card('5D')],
        { loose: [card('4H')], builds: [build('t5', [card('5S')], 5, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't5', loose: ['4H'], value: 5 } },
        false,
      );
      check(
        'played ace + loose ace adds a 15-group to a 15-build (holds 2S)',
        '0',
        [card('AS'), card('AD'), card('2S')],
        { loose: [card('AC')], builds: [build('t15', [card('KH')], 15, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't15', loose: ['AC'], value: 15 } },
        true,
      );
      check(
        'played ace + loose 2 adds a 16-group to a 16-build (holds 10D)',
        '0',
        [card('AS'), card('AD'), card('10D')],
        { loose: [card('2H')], builds: [build('t16', [card('KC')], 16, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't16', loose: ['2H'], value: 16 } },
        true,
      );
      check(
        'played ace alone cannot add to a 16-build',
        '0',
        [card('AS'), card('AD'), card('10D')],
        { loose: [], builds: [build('t16', [card('KC')], 16, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't16', loose: [], value: 16 } },
        false,
      );
      check(
        '5.2 add uses loose table 10D as 10 (2 + 10 = 12-group)',
        '0',
        [card('2H'), card('QS')],
        { loose: [card('10D')], builds: [build('t12', [card('KC')], 12, false, '1')] },
        { cardId: '2H', action: { type: 'add', buildId: 't12', loose: ['10D'], value: 12 } },
        true,
      );
      // 2S alone is a 15-group arithmetically, but playing the only 2S leaves
      // no 2S in hand to reserve the (still owned) 15-build.
      check(
        'played 2S alone to 15-build fails reservation (only one 2S)',
        '0',
        [card('2S'), card('10D')],
        { loose: [], builds: [build('t15', [card('KH')], 15, false, '1')] },
        { cardId: '2S', action: { type: 'add', buildId: 't15', loose: [], value: 15 } },
        false,
      );
      check(
        'played 2S + loose ace adds a 16-group to a 16-build (holds 10D)',
        '0',
        [card('2S'), card('10D')],
        { loose: [card('AH')], builds: [build('t16', [card('KC')], 16, false, '1')] },
        { cardId: '2S', action: { type: 'add', buildId: 't16', loose: ['AH'], value: 16 } },
        true,
      );
      // 10D alone is a 16-group arithmetically, but playing the only 10D leaves
      // no 10D in hand to reserve the still owned 16-build.
      check(
        'played 10D alone to 16-build fails reservation (only one 10D)',
        '0',
        [card('10D'), card('KS')],
        { loose: [], builds: [build('t16', [card('KC')], 16, false, '1')] },
        { cardId: '10D', action: { type: 'add', buildId: 't16', loose: [], value: 16 } },
        false,
      );
      check(
        '5.2 add to multiple build allowed',
        '0',
        [card('5C'), card('5D')],
        { loose: [], builds: [build('t5m', [card('5S'), card('AH')], 5, true, '1')] },
        { cardId: '5C', action: { type: 'add', buildId: 't5m', loose: [], value: 5 } },
        true,
      );
      check(
        '5.2 add to build unreserved after (no matching held value)',
        '0',
        [card('5C'), card('4D')],
        { loose: [], builds: [build('t5m', [card('5S'), card('AH')], 5, true, '1')] },
        { cardId: '5C', action: { type: 'add', buildId: 't5m', loose: [], value: 5 } },
        false,
      );
      check(
        '5.2 folding forbidden even for matching single build',
        '0',
        [card('AS'), card('AD')],
        {
          loose: [],
          builds: [
            build('t14', [card('KH'), card('AC')], 14, false, '1'),
            build('f14', [card('KC'), card('AH')], 14, false, '1'),
          ],
        },
        { cardId: 'AS', action: { type: 'add', buildId: 't14', loose: [], foldedBuildId: 'f14', value: 14 } },
        false,
      );
    }

    // --- 5.1 raises: handValue added, max 16, folding single only -------
    {
      check(
        'raise 2-build with ace (14) -> 16 holding 10D',
        '0',
        [card('AS'), card('10D')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't2', loose: [], value: 16 } },
        true,
      );
      check(
        'raise 2-build with ace -> 16 unreserved without 10D',
        '0',
        [card('AS'), card('2S')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't2', loose: [], value: 16 } },
        false,
      );
      check(
        'raise 2-build with ace to wrong value 15 rejected',
        '0',
        [card('AS'), card('10D')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't2', loose: [], value: 15 } },
        false,
      );
      check(
        'raise 2-build with king (13) -> 15 holding 2S',
        '0',
        [card('KH'), card('2S')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'KH', action: { type: 'add', buildId: 't2', loose: [], value: 15 } },
        true,
      );
      check(
        'raise 2-build with king -> 15 unreserved without 2S',
        '0',
        [card('KH'), card('10D')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'KH', action: { type: 'add', buildId: 't2', loose: [], value: 15 } },
        false,
      );
      check(
        'raise 2-build with queen (12) -> 14 holding ace',
        '0',
        [card('QH'), card('AS')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: [], value: 14 } },
        true,
      );
      check(
        'raise 2-build with queen -> 14 unreserved without ace',
        '0',
        [card('QH'), card('KS')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: [], value: 14 } },
        false,
      );
      check(
        'raise 2-build with jack (11) -> 13 holding king',
        '0',
        [card('JH'), card('KS')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'JH', action: { type: 'add', buildId: 't2', loose: [], value: 13 } },
        true,
      );
      check(
        'raise 2-build with jack -> 13 unreserved without king',
        '0',
        [card('JH'), card('QH')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'JH', action: { type: 'add', buildId: 't2', loose: [], value: 13 } },
        false,
      );
      check(
        'raise 3-build with king -> 16 holding 10D',
        '0',
        [card('KH'), card('10D')],
        { loose: [], builds: [build('t3', [card('3C')], 3, false, '1')] },
        { cardId: 'KH', action: { type: 'add', buildId: 't3', loose: [], value: 16 } },
        true,
      );
      check(
        'raise 13-build with ace -> 27 illegal',
        '0',
        [card('AS'), card('AD')],
        { loose: [], builds: [build('t13', [card('KS')], 13, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't13', loose: [], value: 16 } },
        false,
      );
      check(
        'raise 13-build with ace action value 27 out of range rejected',
        '0',
        [card('AS'), card('AD')],
        { loose: [], builds: [build('t13', [card('KS')], 13, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't13', loose: [], value: 27 } },
        false,
      );
      check(
        'raise 9-build with ace -> 23 illegal',
        '0',
        [card('AS'), card('AD')],
        { loose: [], builds: [build('t9', [card('9H')], 9, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't9', loose: [], value: 16 } },
        false,
      );
      check(
        'raise 2-build with 2S (15) -> 17 illegal',
        '0',
        [card('2S'), card('10D')],
        { loose: [], builds: [build('t2', [card('2C')], 2, false, '1')] },
        { cardId: '2S', action: { type: 'add', buildId: 't2', loose: [], value: 16 } },
        false,
      );
      check(
        'raise 13-build with 3 -> 16 holding 10D (boundary valid)',
        '0',
        [card('3H'), card('10D')],
        { loose: [], builds: [build('t13', [card('KS')], 13, false, '1')] },
        { cardId: '3H', action: { type: 'add', buildId: 't13', loose: [], value: 16 } },
        true,
      );
      check(
        'raise 13-build with 4 -> 17 illegal',
        '0',
        [card('4H'), card('10D')],
        { loose: [], builds: [build('t13', [card('KS')], 13, false, '1')] },
        { cardId: '4H', action: { type: 'add', buildId: 't13', loose: [], value: 16 } },
        false,
      );
      check(
        'raise 2 with Q to 14 + loose K+A group (sum 14) valid',
        '0',
        [card('QH'), card('AS'), card('4C')],
        { loose: [card('KH'), card('AH')], builds: [build('t2', [card('2C')], 2, false, '1')] },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: ['KH', 'AH'], value: 14 } },
        true,
      );
      check(
        'raise 2 with Q to 14 + lone loose ace (table 1) invalid',
        '0',
        [card('QH'), card('AS'), card('4C')],
        { loose: [card('AH')], builds: [build('t2', [card('2C')], 2, false, '1')] },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: ['AH'], value: 14 } },
        false,
      );
      check(
        'raise 2 with Q to 14 + loose table 10D+4H group valid',
        '0',
        [card('QH'), card('AS')],
        { loose: [card('10D'), card('4H')], builds: [build('t2', [card('2C')], 2, false, '1')] },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: ['10D', '4H'], value: 14 } },
        true,
      );
      check(
        'raise 2 with 10D (16) -> 18 illegal',
        '0',
        [card('10D'), card('AS')],
        { loose: [], builds: [build('t2', [card('2C')], 2, false, '1')] },
        { cardId: '10D', action: { type: 'add', buildId: 't2', loose: [], value: 16 } },
        false,
      );

      // Fold a single 14-build.
      const table14: TableState = {
        loose: [],
        builds: [
          build('t2', [card('2C')], 2, false, '1'),
          build('f14single', [card('KH')], 14, false, '1'),
          build('f14multi', [card('KC')], 14, true, '1'),
        ],
      };
      check(
        'raise 2 with Q folding single 14-build valid',
        '0',
        [card('QH'), card('AS')],
        table14,
        {
          cardId: 'QH',
          action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'f14single', value: 14 },
        },
        true,
      );
      check(
        'folding a multiple 14-build forbidden',
        '0',
        [card('QH'), card('AS')],
        table14,
        {
          cardId: 'QH',
          action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'f14multi', value: 14 },
        },
        false,
      );
      // Fold a single 15-build.
      const table15: TableState = {
        loose: [],
        builds: [
          build('t2', [card('2D')], 2, false, '1'),
          build('f15single', [card('KD')], 15, false, '1'),
          build('f15multi', [card('KC')], 15, true, '1'),
        ],
      };
      check(
        'raise 2 with K folding single 15-build valid',
        '0',
        [card('KH'), card('2S')],
        table15,
        {
          cardId: 'KH',
          action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'f15single', value: 15 },
        },
        true,
      );
      check(
        'folding a multiple 15-build forbidden',
        '0',
        [card('KH'), card('2S')],
        table15,
        {
          cardId: 'KH',
          action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'f15multi', value: 15 },
        },
        false,
      );
      // Fold a single 16-build.
      const table16: TableState = {
        loose: [],
        builds: [
          build('t2', [card('2C')], 2, false, '1'),
          build('f16single', [card('KD')], 16, false, '1'),
          build('f16multi', [card('KC')], 16, true, '1'),
        ],
      };
      check(
        'raise 2 with ace folding single 16-build valid',
        '0',
        [card('AS'), card('10D')],
        table16,
        {
          cardId: 'AS',
          action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'f16single', value: 16 },
        },
        true,
      );
      check(
        'folding a multiple 16-build forbidden',
        '0',
        [card('AS'), card('10D')],
        table16,
        {
          cardId: 'AS',
          action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'f16multi', value: 16 },
        },
        false,
      );
      check(
        'raise multiple build forbidden',
        '0',
        [card('QH'), card('AS')],
        { loose: [], builds: [build('tm', [card('2C')], 2, true, '1')] },
        { cardId: 'QH', action: { type: 'add', buildId: 'tm', loose: [], value: 14 } },
        false,
      );
      check(
        'fold target itself forbidden',
        '0',
        [card('QH'), card('AS')],
        { loose: [], builds: [build('t2', [card('2C')], 2, false, '1')] },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 't2', value: 14 } },
        false,
      );
      check(
        'fold wrong-valued build forbidden',
        '0',
        [card('QH'), card('AS')],
        {
          loose: [],
          builds: [
            build('t2', [card('2C')], 2, false, '1'),
            build('f13', [card('KH')], 13, false, '1'),
          ],
        },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'f13', value: 14 } },
        false,
      );
      check(
        'raise own single build forbidden even with the new reserve card',
        '0',
        [card('2C'), card('2S')],
        { loose: [], builds: [build('own13', [card('KS')], 13, false, '0')] },
        { cardId: '2C', action: { type: 'add', buildId: 'own13', loose: [], value: 15 } },
        false,
      );
      check(
        'opponent may raise the same single build',
        '1',
        [card('2C'), card('2S')],
        { loose: [], builds: [build('own13', [card('KS')], 13, false, '0')] },
        { cardId: '2C', action: { type: 'add', buildId: 'own13', loose: [], value: 15 } },
        true,
      );
      check(
        'add matching group to own build at the same value stays legal',
        '0',
        [card('KC'), card('KS')],
        { loose: [], builds: [build('own13', [card('QH'), card('AD')], 13, false, '0')] },
        { cardId: 'KC', action: { type: 'add', buildId: 'own13', loose: [], value: 13 } },
        true,
      );
      check(
        'raise opponent 2-build to 14 may not fold in your own 14-build',
        '0',
        [card('QH'), card('AS')],
        {
          loose: [],
          builds: [
            build('t2', [card('2C')], 2, false, '1'),
            build('own14', [card('KH'), card('4D')], 14, false, '0'),
          ],
        },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'own14', value: 14 } },
        false,
      );
      check(
        'raise opponent 2-build to 14 may fold in the opponent 14-build',
        '0',
        [card('QH'), card('AS')],
        {
          loose: [],
          builds: [
            build('t2', [card('2C')], 2, false, '1'),
            build('their14', [card('KH'), card('4D')], 14, false, '1'),
          ],
        },
        { cardId: 'QH', action: { type: 'add', buildId: 't2', loose: [], foldedBuildId: 'their14', value: 14 } },
        true,
      );
    }

    // --- Reservations for 14 / 15 / 16 ---------------------------------
    {
      const ownedBuilds = [
        build('b14a', [card('3S')], 14, false, '0'),
        build('b14b', [card('4S')], 14, false, '0'),
        build('b15a', [card('5S')], 15, false, '0'),
        build('b15b', [card('6S')], 15, false, '0'),
        build('b16a', [card('7S')], 16, false, '0'),
        build('b16b', [card('8S')], 16, false, '0'),
      ];
      check(
        'ace + 2S + 10D cover all owned 14/15/16 builds',
        '0',
        [card('AS'), card('2S'), card('10D'), card('2H')],
        { loose: [card('2C')], builds: ownedBuilds },
        { cardId: '2H', action: { type: 'capture', loose: ['2C'], builds: [] } },
        true,
      );
      check(
        'missing 10D leaves owned 16-builds unreserved',
        '0',
        [card('AS'), card('2S'), card('2H')],
        { loose: [card('2C')], builds: ownedBuilds },
        { cardId: '2H', action: { type: 'capture', loose: ['2C'], builds: [] } },
        false,
      );
      check(
        'missing 2S leaves owned 15-builds unreserved',
        '0',
        [card('AS'), card('10D'), card('2H')],
        { loose: [card('2C')], builds: ownedBuilds },
        { cardId: '2H', action: { type: 'capture', loose: ['2C'], builds: [] } },
        false,
      );
      check(
        'missing ace leaves owned 14-builds unreserved',
        '0',
        [card('2S'), card('10D'), card('2H')],
        { loose: [card('2C')], builds: ownedBuilds },
        { cardId: '2H', action: { type: 'capture', loose: ['2C'], builds: [] } },
        false,
      );
      check(
        'capturing one of two owned 14-builds with last ace leaves other unreserved',
        '0',
        [card('AS'), card('2H')],
        {
          loose: [],
          builds: [
            build('b14a', [card('3S')], 14, false, '0'),
            build('b14b', [card('4S')], 14, false, '0'),
          ],
        },
        { cardId: 'AS', action: { type: 'capture', loose: [], builds: ['b14a'] } },
        false,
      );
      check(
        'capturing both owned 14-builds with last ace legal',
        '0',
        [card('AS'), card('2H')],
        {
          loose: [],
          builds: [
            build('b14a', [card('3S')], 14, false, '0'),
            build('b14b', [card('4S')], 14, false, '0'),
          ],
        },
        { cardId: 'AS', action: { type: 'capture', loose: [], builds: ['b14a', 'b14b'] } },
        true,
      );
      check(
        'capturing one of two owned 16-builds with 10D leaves other unreserved',
        '0',
        [card('10D'), card('2H')],
        {
          loose: [],
          builds: [
            build('b16a', [card('7S')], 16, false, '0'),
            build('b16b', [card('8S')], 16, false, '0'),
          ],
        },
        { cardId: '10D', action: { type: 'capture', loose: [], builds: ['b16a'] } },
        false,
      );
      check(
        'capturing both owned 16-builds with 10D legal',
        '0',
        [card('10D'), card('2H')],
        {
          loose: [],
          builds: [
            build('b16a', [card('7S')], 16, false, '0'),
            build('b16b', [card('8S')], 16, false, '0'),
          ],
        },
        { cardId: '10D', action: { type: 'capture', loose: [], builds: ['b16a', 'b16b'] } },
        true,
      );
    }

    // --- Mixed hand-built enumeration scenario --------------------------
    {
      const table: TableState = {
        loose: [
          card('AS'),
          card('KH'),
          card('QD'),
          card('2C'),
          card('2S'),
          card('3S'),
          card('4D'),
          card('10H'),
        ],
        builds: [build('b0', [card('JS'), card('AC')], 15, false, '1')],
      };
      const hand = [card('2S'), card('9S')];
      assertPosition('mixed enumeration with special cards and 15-build', '0', hand, table);
      const generated = generateLegalPlays('0', hand, table);
      const keys = new Set(generated.map(canonicalKey));
      expect(
        keys.has(
          canonicalKey({
            cardId: '2S',
            action: { type: 'capture', loose: ['KH', '2C'], builds: ['b0'] },
          }),
        ),
      ).toBe(true);
      expect(
        keys.has(
          canonicalKey({
            cardId: '2S',
            action: { type: 'capture', loose: ['QD', '3S'], builds: ['b0'] },
          }),
        ),
      ).toBe(true);
      // Player owns no build, so trail is legal for both cards.
      expect(keys.has(canonicalKey({ cardId: '2S', action: { type: 'trail' } }))).toBe(true);
      expect(keys.has(canonicalKey({ cardId: '9S', action: { type: 'trail' } }))).toBe(true);
    }

    // --- Apply output checks -------------------------------------------
    {
      const applyCheck = (
        label: string,
        player: PlayerId,
        hand: Card[],
        table: TableState,
        play: Play,
        verify: (result: ReturnType<typeof applyPlayCore>) => void,
      ) => {
        expect(validatePlay(player, hand, table, play), `${label}: play should be legal`).toBe(true);
        const core = makeCore({ player, hand, table });
        const before = JSON.stringify(core);
        let result: ReturnType<typeof applyPlayCore>;
        try {
          result = applyPlayCore(core, player, play);
        } catch (err) {
          throw new Error(`${label}: apply threw ${String(err)}`);
        }
        expect(JSON.stringify(core), `${label}: input mutated`).toBe(before);
        verify(result);
      };

      // Build: played ace (14) + loose ace (1) = single 15-build.
      applyCheck(
        'apply build A + loose A -> single 15',
        '0',
        [card('AS'), card('2S')],
        { loose: [card('AC')], builds: [] },
        { cardId: 'AS', action: { type: 'build', loose: ['AC'], value: 15 } },
        (result) => {
          const b = result.core.table.builds.find((x) => x.lastAddedBy === '0' && x.value === 15);
          expect(b).toBeDefined();
          expect(b?.multiple).toBe(false);
          expect(b?.cards.map((c) => c.id).sort()).toEqual(['AC', 'AS']);
          expect(result.core.hands['0'].map((c) => c.id)).toEqual(['2S']);
          expect(result.core.table.loose).toEqual([]);
          expect(result.swept).toBe(false);
        },
      );

      // Build: played ace (14) + loose 14-group -> multiple 14-build.
      applyCheck(
        'apply build A + loose 14-group -> multiple 14',
        '0',
        [card('AS'), card('AD')],
        { loose: [card('KH'), card('AC')], builds: [] },
        { cardId: 'AS', action: { type: 'build', loose: ['KH', 'AC'], value: 14 } },
        (result) => {
          const b = result.core.table.builds.find((x) => x.lastAddedBy === '0' && x.value === 14);
          expect(b).toBeDefined();
          expect(b?.multiple).toBe(true);
          expect(b?.cards.map((c) => c.id).sort()).toEqual(['AC', 'AS', 'KH']);
          expect(result.core.hands['0'].map((c) => c.id)).toEqual(['AD']);
        },
      );

      // 5.2 add: played ace alone adds a 14-group to a 14-build.
      applyCheck(
        'apply 5.2 add ace alone to 14-build',
        '0',
        [card('AS'), card('AD')],
        { loose: [], builds: [build('t14', [card('KC'), card('AC')], 14, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't14', loose: [], value: 14 } },
        (result) => {
          const t = result.core.table.builds[0];
          expect(t.value).toBe(14);
          expect(t.multiple).toBe(true);
          expect(t.lastAddedBy).toBe('0');
          expect(t.cards.map((c) => c.id).sort()).toEqual(['AC', 'AS', 'KC']);
          expect(result.core.hands['0'].map((c) => c.id)).toEqual(['AD']);
        },
      );

      // Raise: 2-build + played ace (14) -> single 16-build.
      applyCheck(
        'apply raise 2 + ace -> single 16',
        '0',
        [card('AS'), card('10D')],
        { loose: [], builds: [build('t2', [card('2H')], 2, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't2', loose: [], value: 16 } },
        (result) => {
          const t = result.core.table.builds[0];
          expect(t.value).toBe(16);
          expect(t.multiple).toBe(false);
          expect(t.lastAddedBy).toBe('0');
          expect(t.cards.map((c) => c.id).sort()).toEqual(['2H', 'AS']);
          expect(result.core.hands['0'].map((c) => c.id)).toEqual(['10D']);
        },
      );

      // Raise: 2-build + ace + loose group sum 16 -> multiple 16-build.
      applyCheck(
        'apply raise 2 + ace + loose 13+3 -> multiple 16',
        '0',
        [card('AS'), card('10D')],
        { loose: [card('KH'), card('3H')], builds: [build('t2', [card('2C')], 2, false, '1')] },
        { cardId: 'AS', action: { type: 'add', buildId: 't2', loose: ['KH', '3H'], value: 16 } },
        (result) => {
          const t = result.core.table.builds[0];
          expect(t.value).toBe(16);
          expect(t.multiple).toBe(true);
          expect(t.lastAddedBy).toBe('0');
          expect(t.cards.map((c) => c.id).sort()).toEqual(['2C', '3H', 'AS', 'KH']);
          expect(result.core.table.loose).toEqual([]);
          expect(result.core.hands['0'].map((c) => c.id)).toEqual(['10D']);
        },
      );

      // Trail: 2S/10D/ace become loose table cards with tableValue.
      applyCheck(
        'apply trail 2S puts it on table',
        '0',
        [card('2S')],
        { loose: [], builds: [] },
        { cardId: '2S', action: { type: 'trail' } },
        (result) => {
          expect(result.core.table.loose.map((c) => c.id)).toEqual(['2S']);
          expect(result.core.hands['0']).toEqual([]);
        },
      );
    }
  });
});
