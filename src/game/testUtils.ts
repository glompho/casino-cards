import { createDeck, makeCard } from './cards';
import type { Card, Suit } from './cards';
import { generateLegalPlays, playKey } from './legal';
import type { Build, CoreState, Play, PlayerId, TableState } from './types';

/* ------------------------------------------------------------------ */
/* Seeded randomness                                                    */
/* ------------------------------------------------------------------ */

/** Deterministic PRNG (mulberry32) for reproducible seeded tests. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A full 52-card deck shuffled with `rng`. */
export function shuffledDeck(rng: () => number): Card[] {
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/* ------------------------------------------------------------------ */
/* Card and table fixtures                                              */
/* ------------------------------------------------------------------ */

/** Parse short card codes: "AS", "10D" or "TD", "KH". */
export function c(code: string): Card {
  const suit = code.slice(-1) as Suit;
  let r = code.slice(0, -1);
  if (r === 'T') r = '10';
  const rank = r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r);
  return makeCard(rank, suit);
}

export function cs(codes: string): Card[] {
  return codes.trim().split(/\s+/).map(c);
}

export function bld(
  id: string,
  value: number,
  multiple: boolean,
  lastAddedBy: PlayerId,
  codes: string,
): Build {
  return { id, value, multiple, lastAddedBy, cards: cs(codes) };
}

export function tbl(loose: string, builds: Build[] = []): TableState {
  return { loose: loose ? cs(loose) : [], builds };
}

export function core(hand: string, table: TableState, extra: Partial<CoreState> = {}): CoreState {
  return {
    hands: { '0': cs(hand), '1': [] },
    table,
    captured: { '0': [], '1': [] },
    sweeps: { '0': 0, '1': 0 },
    lastCapturer: null,
    nextBuildSeq: 1,
    ...extra,
  };
}

/* ------------------------------------------------------------------ */
/* Legal-play helpers                                                   */
/* ------------------------------------------------------------------ */

/** Canonical, sorted keys for comparing sets of plays. */
export function keys(plays: Play[]): string[] {
  return plays.map(playKey).sort();
}

export function playsFor(hand: string, table: TableState, player: PlayerId = '0'): Play[] {
  return generateLegalPlays(player, cs(hand), table);
}

export function hasPlay(hand: string, table: TableState, play: Play, player: PlayerId = '0'): boolean {
  return keys(playsFor(hand, table, player)).includes(keys([play])[0]);
}

export function acts(plays: Play[], type: Play['action']['type']): Play[] {
  return plays.filter((p) => p.action.type === type);
}

export function capture(cardId: string, loose: string, builds: string[] = []): Play {
  return { cardId, action: { type: 'capture', loose: loose ? cs(loose).map((x) => x.id) : [], builds } };
}
