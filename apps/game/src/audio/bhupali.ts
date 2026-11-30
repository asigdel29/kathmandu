/**
 * The score's grammar: a sparse, generative line in the Bhupali pentatonic scale (Sa Re Ga Pa Dha) for the felt piano.
 *
 * Every note is a degree of the scale (Sa Re Ga Pa Dha, in any octave); Ma and Ni do not exist here. A phrase is a few
 * notes that walk the scale ladder by small steps, lean toward Ga (the scale's centre of gravity), and come home on Sa,
 * Ga or Pa; a low Sa (and now and then a low Pa) sits under its first beat like a drone touched once. After each phrase
 * the music rests: a few beats by day, longer by night, and every fourth phrase or so a long rest of 14 s or more.
 * Night is slower (46 bpm against 60), quieter (0.68 x the velocity), shorter and thinner.
 *
 * Everything here is pure and seeded: the live player and the offline render (capture) ask the same sequencer, so the
 * piece in the page and the piece in the video are the same piece.
 */
import { hashSeed } from '../paper/lib/paper-sound.js';
import type { Score, ScoreEvent } from '../paper/lib/paper-music.js';

/** Sa of the piece: G3 (MIDI 55), so the melody lies between 50 and 67 and the drone near 38-43, warm and low. */
export const SA_MIDI = 55;
export const BHUPALI_SEMITONES = [0, 2, 4, 7, 9] as const;
export const BHUPALI_NAMES = ['Sa', 'Re', 'Ga', 'Pa', 'Dha'] as const;
export type DegreeName = (typeof BHUPALI_NAMES)[number];

const mod = (n: number, m: number) => ((n % m) + m) % m;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The scale as a ladder: index 0 is Sa, 1 Re, 2 Ga, 3 Pa, 4 Dha, 5 the Sa above, -1 the Dha below. */
export function degreeToMidi(index: number, sa = SA_MIDI): number {
  return sa + 12 * Math.floor(index / 5) + BHUPALI_SEMITONES[mod(index, 5)]!;
}

export function isBhupali(midi: number, sa = SA_MIDI): boolean {
  return (BHUPALI_SEMITONES as readonly number[]).includes(mod(Math.round(midi) - sa, 12));
}

export function degreeName(midi: number, sa = SA_MIDI): DegreeName | undefined {
  const i = (BHUPALI_SEMITONES as readonly number[]).indexOf(mod(Math.round(midi) - sa, 12));
  return i < 0 ? undefined : BHUPALI_NAMES[i];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Beats per minute: 60 by day, 46 at night. */
export function bpmFor(night: number): number {
  return Math.round(60 - 14 * clamp(night, 0, 1));
}

export interface ScoreNote { t: number; midi: number; vel: number; pan: number }
export interface Phrase {
  /** Notes with times in seconds from the phrase's start. */
  notes: ScoreNote[];
  /** Seconds from the phrase's start to the start of the next one: the notes, the last one's ring and the rest. */
  length: number;
}

/** Ladder range of the melody: the Pa below to the Sa above next: MIDI 50-67. */
const LOW = -2, HIGH = 5;
/** Where a phrase may come home: Sa (both octaves), Ga, Pa. */
const HOME = [0, 2, 3, 5] as const;
const STEPS = [[-2, 0.12], [-1, 0.38], [0, 0.04], [1, 0.3], [2, 0.16]] as const;

function pick<T>(r: () => number, items: readonly (readonly [T, number])[]): T {
  let total = 0;
  for (const [, w] of items) total += w;
  let x = r() * total;
  for (const [v, w] of items) { x -= w; if (x <= 0) return v; }
  return items[items.length - 1]![0];
}

/** One phrase, a pure function of (seed, index, night 0..1). */
export function composePhrase(seed: number, index: number, night: number): Phrase {
  const n = clamp(night, 0, 1);
  const r = mulberry32(hashSeed('bhupali', seed, index));
  const beat = 60 / bpmFor(n);
  const count = Math.max(2, 3 + Math.floor(r() * 4) - Math.round(n * 1.6));
  const velScale = 1 - 0.32 * n;
  const jitter = () => (r() - 0.5) * 0.03 * beat;

  // the melody: small steps on the ladder, pulled toward Ga, home on Sa, Ga or Pa
  let at: number = pick(r, [[2, 3], [3, 3], [4, 2], [5, 1], [0, 1]] as const);
  const ladder: number[] = [at];
  for (let k = 1; k < count; k++) {
    let step = pick(r, STEPS);
    const lean = at > 3 ? -1 : at < 0 ? 1 : 0; // away from the edges of the range
    if (lean !== 0 && r() < 0.55) step = lean * Math.abs(step || 1);
    at = clamp(at + step, LOW, HIGH);
    ladder.push(at);
  }
  const last = ladder[ladder.length - 1]!;
  const homes = [...HOME].sort((a, b) => Math.abs(a - last) - Math.abs(b - last));
  ladder[ladder.length - 1] = r() < 0.65 ? homes[0]! : homes[1]!;

  const notes: ScoreNote[] = [];
  let t = 0;
  ladder.forEach((deg, k) => {
    const lastNote = k === ladder.length - 1;
    const accent = deg === 2 ? 1.1 : 1; // Ga leads the phrase a little
    notes.push({ t: Math.max(0, t + (k === 0 ? 0 : jitter())), midi: degreeToMidi(deg), vel: (0.19 + r() * 0.06) * velScale * accent * (lastNote ? 0.92 : 1), pan: 0.15 });
    t += lastNote ? 0 : beat * pick(r, [[1, 3], [1.5, 2], [2, 2]] as const);
  });

  // the drone: a low Sa under the first beat, now and then a low Pa a little later
  notes.push({ t: 0, midi: degreeToMidi(-5), vel: 0.13 * velScale, pan: -0.2 });
  if (r() < 0.55) notes.push({ t: beat * 2, midi: degreeToMidi(-7), vel: 0.1 * velScale, pan: -0.2 });

  // the rest: a few beats, longer by night; now and then a long one
  const ring = beat * 3;
  const restBeats = n < 0.5 ? 3 + Math.floor(r() * 4) : 5 + Math.floor(r() * 6);
  const long = r() < 0.24;
  const rest = long ? (14 + r() * 10) * (1 + 0.5 * n) : restBeats * beat;
  notes.sort((a, b) => a.t - b.t);
  return { notes, length: t + ring + rest };
}

/** Walks the phrases in order, handing out the notes whose phrases start before a horizon (live: a second or two ahead). */
export class ScoreSequencer {
  private index = 0;
  private nextStart: number;
  constructor(readonly seed = 17, startOffset = 1.5) { this.nextStart = startOffset; }

  /** All notes of the phrases that start before `until` seconds, with absolute times; `nightAt(t)` is the night amount at a phrase start. */
  take(until: number, nightAt: (t: number) => number): (ScoreNote & { kind: 'piano' })[] {
    const out: (ScoreNote & { kind: 'piano' })[] = [];
    while (this.nextStart < until) {
      const p = composePhrase(this.seed, this.index++, nightAt(this.nextStart));
      for (const n of p.notes) out.push({ ...n, t: n.t + this.nextStart, kind: 'piano' });
      this.nextStart += p.length;
    }
    return out;
  }
}

/** The offline score of `seconds` for the kit's renderer: timed notes only (no loop), the kit's own piano and hall. */
export function scoreFor(seed: number, seconds: number, nightAt: (t: number) => number, extra: ScoreEvent[] = []): Score {
  const notes: ScoreEvent[] = new ScoreSequencer(seed).take(seconds, nightAt).map((n) => ({ ...n }));
  return { bars: [], notes: [...notes, ...extra].sort((a, b) => a.t - b.t), seed, bpm: 60, startOffset: 0 };
}
