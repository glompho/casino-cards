import { describe, expect, it } from 'vitest';
import { buildBotView, chooseBotPlay } from './bot';
import type { BotView } from './bot';
import { createDeck } from './cards';
import { createInitialState } from './hand';
import { validatePlay } from './legal';
import { bld, cs, tbl } from './testUtils';

/* ------------------------------------------------------------------ */
/* Bot                                                                  */
/* ------------------------------------------------------------------ */

describe('bot', () => {
  it('takes a scoring card through a face-card sum', () => {
    const view: BotView = {
      botId: '1',
      hand: cs('KS 4H 2C 5D'),
      table: tbl('QH AC 10C'),
      captured: { '0': [], '1': [] },
      sweeps: { '0': 0, '1': 0 },
      deckCount: 30,
      opponentHandCount: 3,
    };
    // The king takes the queen + ace (12 + 1 = 13); nothing else can capture.
    const play = chooseBotPlay(view);
    expect(play.action.type).toBe('capture');
    expect(play.cardId).toBe('KS');
    expect(play.action.type === 'capture' && [...play.action.loose].sort()).toEqual(['AC', 'QH']);
  });

  it('returns a legal play and never mutates the view', () => {
    const view: BotView = {
      botId: '1',
      hand: cs('5S 8H 10D QS'),
      table: tbl('3C 5D 6H 7H', [bld('b1', 7, false, '0', '3D 4C')]),
      captured: { '0': cs('AH'), '1': cs('2C 3S') },
      sweeps: { '0': 0, '1': 0 },
      deckCount: 24,
      opponentHandCount: 4,
    };
    const before = JSON.stringify(view);
    const play = chooseBotPlay(view);
    expect(JSON.stringify(view)).toBe(before);
    expect(validatePlay('1', view.hand, view.table, play)).toBe(true);
  });

  it('buildView hides the deck order and the opponent hand', () => {
    const G = createInitialState(createDeck(), '1');
    const view = buildBotView(G, '1');
    expect(view).not.toHaveProperty('deck');
    expect(view).not.toHaveProperty('hands');
    expect(view.hand).toBe(G.hands['1']);
    expect(view.deckCount).toBe(40);
    expect(view.opponentHandCount).toBe(4);
    expect(Object.keys(view).sort()).toEqual(
      ['botId', 'captured', 'deckCount', 'hand', 'opponentHandCount', 'sweeps', 'table'].sort(),
    );
  });
});
