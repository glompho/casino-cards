import { describe, expect, it } from 'vitest';
import type { StorageLike } from './persistence';
import { DEFAULT_PREFS, PREFS_KEY, cueForAction, loadPrefs, savePrefs } from './sound';
import type { Play } from '../game/types';

function memoryStorage(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  const storage: StorageLike = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
  return { storage, map };
}

describe('sound preferences', () => {
  it('defaults to sound on and manual play when storage is missing, empty or corrupt', () => {
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(memoryStorage().storage)).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(memoryStorage({ [PREFS_KEY]: '{oops' }).storage)).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(memoryStorage({ [PREFS_KEY]: '{"muted":"yes"}' }).storage)).toEqual(DEFAULT_PREFS);
  });

  it('round-trips the mute and play-mode preferences under its own key', () => {
    const { storage, map } = memoryStorage();
    expect(savePrefs({ muted: true, playMode: 'guided' }, storage)).toBe(true);
    expect(JSON.parse(map.get(PREFS_KEY) ?? '{}')).toEqual({ muted: true, playMode: 'guided' });
    expect(loadPrefs(storage)).toEqual({ muted: true, playMode: 'guided' });

    expect(savePrefs({ muted: false, playMode: 'manual' }, storage)).toBe(true);
    expect(loadPrefs(storage)).toEqual({ muted: false, playMode: 'manual' });
  });

  it('fills missing fields from older or partial preferences', () => {
    expect(loadPrefs(memoryStorage({ [PREFS_KEY]: '{"muted":true}' }).storage)).toEqual({
      muted: true,
      playMode: 'manual',
    });
    expect(
      loadPrefs(memoryStorage({ [PREFS_KEY]: '{"playMode":"guided"}' }).storage),
    ).toEqual({ muted: false, playMode: 'guided' });
    expect(
      loadPrefs(memoryStorage({ [PREFS_KEY]: '{"muted":false,"playMode":"weird"}' }).storage),
    ).toEqual({ muted: false, playMode: 'manual' });
  });

  it('fails safely when storage is unavailable or a write throws', () => {
    expect(savePrefs({ muted: true, playMode: 'guided' }, null)).toBe(false);
    const failing: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    expect(loadPrefs(failing)).toEqual(DEFAULT_PREFS);
    expect(savePrefs({ muted: true, playMode: 'guided' }, failing)).toBe(false);
  });
});

describe('cueForAction', () => {
  const capture: Play = { cardId: '7D', action: { type: 'capture', loose: ['5C'], builds: [] } };
  const trail: Play = { cardId: '7D', action: { type: 'trail' } };
  const build: Play = { cardId: '3C', action: { type: 'build', loose: ['4H'], value: 7 } };
  const add: Play = { cardId: '5C', action: { type: 'add', buildId: 'b1', loose: [], value: 12 } };

  it('maps sweeps to chime, captures to snap and other plays to flick', () => {
    expect(cueForAction(null)).toBeNull();
    expect(cueForAction({ play: capture, swept: true })).toBe('chime');
    expect(cueForAction({ play: capture })).toBe('snap');
    expect(cueForAction({ play: trail })).toBe('flick');
    expect(cueForAction({ play: build })).toBe('flick');
    expect(cueForAction({ play: add })).toBe('flick');
  });
});
