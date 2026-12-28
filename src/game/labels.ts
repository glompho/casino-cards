import { buildTotal, cardLabel, labelFromId, tableTotal } from './cards';
import type { Card } from './cards';
import type { Build, Play, TableState } from './types';

export function buildTitle(b: Build): string {
  return `${b.multiple ? 'Multiple' : 'Single'} ${b.value}-build`;
}

export function buildContents(b: Build): string {
  return b.cards.map(cardLabel).join(' + ');
}

function cardText(ids: readonly string[], hand: readonly Card[], table: TableState): string {
  const all = [...hand, ...table.loose, ...table.builds.flatMap((b) => b.cards)];
  return ids
    .map((id) => {
      const c = all.find((x) => x.id === id);
      return c ? cardLabel(c) : labelFromId(id);
    })
    .join(', ');
}

function listWithAnd(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function looseLabels(ids: readonly string[], table: TableState): string[] {
  return ids.map((id) => {
    const c = table.loose.find((x) => x.id === id);
    return c ? cardLabel(c) : labelFromId(id);
  });
}

/** Resolve loose-card ids to the table cards they name. */
function looseCards(ids: readonly string[], table: TableState): Card[] {
  return ids
    .map((id) => table.loose.find((x) => x.id === id))
    .filter((c): c is Card => Boolean(c));
}

/** Whether a played card plus loose helpers form more than one group of `value`. */
function buildBecomesMultiple(played: Card | undefined, loose: readonly Card[], value: number): boolean {
  return (played ? buildTotal(played, loose) : tableTotal(loose)) / value > 1;
}

export interface PlayOptionText {
  /** Short bold verb phrase, e.g. "Capture 3 cards". */
  verb: string;
  /** What happens to the table, e.g. "5♣ + 4♥ + the 9-build". */
  detail: string;
  /** Optional tag such as "sweep" or "stays single". */
  note?: string;
  /** True when this play empties the table. */
  isSweep: boolean;
}

function actionSummary(play: Play, table: TableState): { isSweep: boolean } {
  const a = play.action;
  if (a.type !== 'capture') return { isSweep: false };
  const looseLeft = table.loose.length - a.loose.length;
  const buildsLeft = table.builds.length - a.builds.length;
  return { isSweep: looseLeft === 0 && buildsLeft === 0 };
}

/** Compact label for one option in the action chooser. */
export function describePlayOption(play: Play, hand: readonly Card[], table: TableState): PlayOptionText {
  const a = play.action;
  const played = hand.find((c) => c.id === play.cardId);
  const { isSweep } = actionSummary(play, table);

  switch (a.type) {
    case 'capture': {
      const builds = a.builds
        .map((id) => table.builds.find((b) => b.id === id))
        .filter((b): b is Build => Boolean(b));
      // Count only the cards taken from the table (the played card is not counted).
      const count = a.loose.length + builds.reduce((s, b) => s + b.cards.length, 0);
      const parts = [...looseLabels(a.loose, table), ...builds.map((b) => `the ${b.value}-build (${buildContents(b)})`)];
      return {
        verb: `Capture ${count} card${count === 1 ? '' : 's'}`,
        detail: parts.join(' + '),
        ...(isSweep ? { note: 'sweep +1' } : {}),
        isSweep,
      };
    }
    case 'build': {
      const loose = looseLabels(a.loose, table);
      // The played card counts by its hand value (ace 14, 2♠ 15, 10♦ 16);
      // loose table cards count by their table values.
      const multiple = buildBecomesMultiple(played, looseCards(a.loose, table), a.value);
      return {
        verb: `Build ${a.value} (${multiple ? 'multiple' : 'single'})`,
        detail: `with ${listWithAnd(loose)}`,
        isSweep: false,
      };
    }
    case 'add': {
      const target = table.builds.find((b) => b.id === a.buildId);
      const loose = looseLabels(a.loose, table);
      const folded = a.foldedBuildId ? table.builds.find((b) => b.id === a.foldedBuildId) : undefined;
      if (!target) {
        return { verb: 'Add to build', detail: cardText(a.loose, hand, table), isSweep: false };
      }
      if (a.value === target.value) {
        const extras = loose.length > 0 ? `with ${listWithAnd(loose)}` : 'played card alone';
        return {
          verb: target.multiple
            ? `Add another group to the multiple ${target.value}-build`
            : `Add to the ${target.value}-build → makes it multiple`,
          detail: extras,
          isSweep: false,
        };
      }
      const extraParts = [...loose, ...(folded ? [`the ${folded.value}-build (${buildContents(folded)})`] : [])];
      const hasExtras = extraParts.length > 0;
      return {
        verb: `Raise ${target.value}-build → ${a.value} (${hasExtras ? 'multiple' : 'single'})`,
        detail: hasExtras ? `fold in ${listWithAnd(extraParts)}` : 'played card only',
        isSweep: false,
      };
    }
    case 'trail': {
      const playedLabel = played ? cardLabel(played) : labelFromId(play.cardId);
      return { verb: 'Trail', detail: `${playedLabel} stays on the table`, isSweep: false };
    }
  }
}

/** Full sentence describing a play, used for the log line and action history. */
export function describePlay(play: Play, hand: readonly Card[], table: TableState, subject: 'You' | 'Bot'): string {
  const a = play.action;
  const played = hand.find((c) => c.id === play.cardId);
  const playedLabel = played ? cardLabel(played) : labelFromId(play.cardId);
  const isYou = subject === 'You';
  const { isSweep } = actionSummary(play, table);

  switch (a.type) {
    case 'capture': {
      const builds = a.builds
        .map((id) => table.builds.find((b) => b.id === id))
        .filter((b): b is Build => Boolean(b));
      const parts = [
        ...looseLabels(a.loose, table),
        ...builds.map((b) => `the ${b.value}-build (${buildContents(b)})`),
      ];
      // Count only the cards taken from the table (the played card is not counted).
      const total = a.loose.length + builds.reduce((s, b) => s + b.cards.length, 0);
      return `${subject} capture${isYou ? '' : 's'} ${total} cards with ${playedLabel}: ${parts.join(' + ')}${
        isSweep ? ' — a sweep!' : '.'
      }`;
    }
    case 'build': {
      const loose = looseLabels(a.loose, table);
      const multiple = buildBecomesMultiple(played, looseCards(a.loose, table), a.value);
      return `${subject} build${isYou ? '' : 's'} ${a.value} (${multiple ? 'multiple' : 'single'}) with ${playedLabel} + ${listWithAnd(loose)}.`;
    }
    case 'add': {
      const target = table.builds.find((b) => b.id === a.buildId);
      const loose = looseLabels(a.loose, table);
      const folded = a.foldedBuildId ? table.builds.find((b) => b.id === a.foldedBuildId) : undefined;
      const targetLabel = target ? `the ${target.multiple ? 'multiple ' : 'single '}${target.value}-build` : 'the build';
      if (target && a.value === target.value) {
        const extras = loose.length > 0 ? ` with ${listWithAnd(loose)}` : '';
        const becomes = target.multiple ? '' : ', making it multiple';
        return `${subject} add${isYou ? '' : 's'} ${playedLabel}${extras} to ${targetLabel}${becomes}.`;
      }
      const extras = [...loose, ...(folded ? [`the ${folded.value}-build (${buildContents(folded)})`] : [])];
      const extraText = extras.length > 0 ? `, folding in ${listWithAnd(extras)}` : '';
      return `${subject} raise${isYou ? '' : 's'} the ${target ? target.value : '?'}-build to ${a.value} with ${playedLabel}${extraText}.`;
    }
    case 'trail':
      return `${subject} trail${isYou ? '' : 's'} ${playedLabel}.`;
  }
}
