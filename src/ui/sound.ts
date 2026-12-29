import type { ActionLog } from '../game/types';
import { defaultStorage } from './persistence';
import type { StorageLike } from './persistence';

/** Tiny preference store, kept separate from the match save. */
export const PREFS_KEY = 'casino-cards:prefs:v1';

/** How much help the board gives: guided lists legal plays and hints, manual hides them. */
export type PlayMode = 'guided' | 'manual';

export interface Prefs {
  muted: boolean;
  playMode: PlayMode;
}

export const DEFAULT_PREFS: Prefs = { muted: false, playMode: 'manual' };

export function loadPrefs(storage: StorageLike | null = defaultStorage()): Prefs {
  if (!storage) return { ...DEFAULT_PREFS };
  try {
    const raw = storage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const record = parsed as { muted?: unknown; playMode?: unknown };
      const playMode: PlayMode =
        record.playMode === 'guided' || record.playMode === 'manual'
          ? record.playMode
          : DEFAULT_PREFS.playMode;
      if (typeof record.muted === 'boolean') {
        return { muted: record.muted, playMode };
      }
      if (record.muted === undefined && record.playMode !== undefined) {
        return { muted: DEFAULT_PREFS.muted, playMode };
      }
    }
  } catch {
    // Corrupt or unavailable prefs fall back to defaults.
  }
  return { ...DEFAULT_PREFS };
}

export function savePrefs(prefs: Prefs, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PREFS_KEY, JSON.stringify({ muted: prefs.muted, playMode: prefs.playMode }));
    return true;
  } catch {
    return false;
  }
}

export type SoundCue = 'flick' | 'snap' | 'chime' | 'tick';

/** Map the latest action to its cue. Sweeps chime; captures snap; other plays flick. */
export function cueForAction(action: Pick<ActionLog, 'play' | 'swept'> | null | undefined): SoundCue | null {
  if (!action) return null;
  if (action.swept) return 'chime';
  if (action.play.action.type === 'capture') return 'snap';
  return 'flick';
}

/* ------------------------------------------------------------------ */
/* Synthesized Web Audio cues (no asset files)                          */
/* ------------------------------------------------------------------ */

const MASTER_GAIN = 0.12;

let muted = false;
let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

type AudioWindow = {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

function audioConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as AudioWindow;
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function ensureContext(): AudioContext | null {
  if (muted) return null;
  if (audioContext) return audioContext;
  const Ctor = audioConstructor();
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = MASTER_GAIN;
    master.connect(ctx.destination);
    audioContext = ctx;
    masterGain = master;
    noiseBuffer = makeNoiseBuffer(ctx);
    return ctx;
  } catch {
    audioContext = null;
    masterGain = null;
    return null;
  }
}

/** Master sound + vibration preference. */
export function setSoundMuted(value: boolean): void {
  muted = value;
}

/** Create/resume the AudioContext on a user gesture (autoplay policies). */
export function unlockSound(): void {
  if (muted) return;
  const ctx = ensureContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

function noiseBurst(
  ctx: AudioContext,
  destination: AudioNode,
  start: number,
  opts: { duration: number; level: number; type: BiquadFilterType; frequency: number; q?: number },
): void {
  if (!noiseBuffer) return;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = opts.type;
  filter.frequency.setValueAtTime(opts.frequency, start);
  if (opts.q !== undefined) filter.Q.setValueAtTime(opts.q, start);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.level), start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(start);
  source.stop(start + opts.duration + 0.02);
}

function tone(
  ctx: AudioContext,
  destination: AudioNode,
  start: number,
  opts: {
    type: OscillatorType;
    frequency: number;
    endFrequency?: number;
    duration: number;
    level: number;
    attack?: number;
  },
): void {
  const osc = ctx.createOscillator();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.frequency, start);
  if (opts.endFrequency !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.endFrequency), start + opts.duration);
  }
  const gain = ctx.createGain();
  const attack = opts.attack ?? 0.008;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.level), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(start);
  osc.stop(start + opts.duration + 0.02);
}

/** Play one quiet synthesized cue. Safe no-op when muted or unsupported. */
export function playSound(cue: SoundCue, gainScale = 1): void {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  const now = ctx.currentTime + 0.005;
  const scale = Math.max(0, gainScale);
  const destination = masterGain;

  switch (cue) {
    case 'flick':
      // Soft card flick: brief band-passed noise.
      noiseBurst(ctx, destination, now, {
        duration: 0.055,
        level: 0.7 * scale,
        type: 'bandpass',
        frequency: 1700,
        q: 0.8,
      });
      break;

    case 'snap':
      // Capture snap: short click plus a tiny blip.
      noiseBurst(ctx, destination, now, {
        duration: 0.028,
        level: 0.85 * scale,
        type: 'highpass',
        frequency: 2400,
      });
      tone(ctx, destination, now + 0.004, {
        type: 'triangle',
        frequency: 520,
        endFrequency: 240,
        duration: 0.055,
        level: 0.45 * scale,
      });
      break;

    case 'chime': {
      // Sweep chime: three quiet ascending notes.
      const notes = [783.99, 1046.5, 1318.51];
      notes.forEach((frequency, index) => {
        tone(ctx, destination, now + index * 0.075, {
          type: 'sine',
          frequency,
          duration: 0.28,
          level: 0.38 * scale,
          attack: 0.012,
        });
      });
      break;
    }

    case 'tick':
      // Invalid-tap tick: very quiet low thud.
      tone(ctx, destination, now, {
        type: 'sine',
        frequency: 130,
        endFrequency: 95,
        duration: 0.04,
        level: 0.35 * scale,
        attack: 0.005,
      });
      break;
  }
}

/** Light vibration on supported devices; respects the mute toggle. */
export function vibrate(pattern: number | number[]): void {
  if (muted || typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & { vibrate?: (value: number | number[]) => boolean };
  if (typeof nav.vibrate !== 'function') return;
  try {
    nav.vibrate(pattern);
  } catch {
    // Vibration blocked or unsupported; ignore.
  }
}
