/**
 * The offline mix for a capture (`capture.py --audio`): the paper sounds the game logged on the fixed clock, and the score,
 * rendered as two stems with the same engine the page plays live (the kit's flaps and steps, its felt piano and hall,
 * the same rumble and wing graphs). The page's hook hands them over as WAVs; the script sets the paper 18 dB under the music.
 */
import { encodeWav16, FLAP_PRESETS, renderOffline, type OfflineEvent } from '../paper/lib/paper-sound.js';
import { renderScoreOffline, type ScoreEvent } from '../paper/lib/paper-music.js';
import { scoreFor } from './bhupali.ts';
import { Rumble, playKnock, playWings } from './graphs.ts';
import { FLAP_FALLOFF_M, FLAP_SPACING_JITTER_S, FLAP_SPACING_S } from './paperSfx.ts';

export interface AudioLog {
  /** Flaps and footsteps, in the kit's offline event shape (t in simulated seconds). */
  events: OfflineEvent[];
  /** Speed under driving, sampled ten times a second. */
  rumble: { t: number; speed: number }[];
  /** Temple bells, as score notes. */
  bells: ScoreEvent[];
  wings: { t: number; seed: number; gain: number; pan: number }[];
  /** Card knocks: a door's soft one, a crash's at its strength. */
  knocks: { t: number; seed: number; strength: number; pan: number }[];
  /** The night amount, sampled once a second (the score is slower and quieter in the dark). */
  night: { t: number; night: number }[];
}

export const newLog = (): AudioLog => ({ events: [], rumble: [], bells: [], wings: [], knocks: [], night: [] });

/** The log's night amount at time t: the last sample at or before it (the first one before any). */
export function nightFromLog(log: Pick<AudioLog, 'night'>, fallback = 0): (t: number) => number {
  return (t) => {
    let v = log.night.length ? log.night[0]!.night : fallback;
    for (const s of log.night) { if (s.t > t) break; v = s.night; }
    return v;
  };
}

export interface MixOptions { sampleRate: number; volume: number; seed: number }

const b64 = (u8: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Gain of the kit's room + limiter chain on a sound that has no room of its own (pre 0.5 x curve 0.5 x master 0.855 x 2). */
const CHAIN_GAIN = 0.5 * 0.5 * 0.855 * 2;

/** The paper stem of the window [from, from + dur), or null where nothing paper sounded. */
export async function renderPaperStem(log: AudioLog, dur: number, from: number, o: MixOptions): Promise<AudioBuffer | null> {
  const inWin = (t: number) => t >= from && t < from + dur;
  const events = log.events.filter((e) => inWin(e.t)).map((e) => ({ ...e, t: e.t - from }));
  const rumble = log.rumble.filter((s) => s.t >= from - 0.5 && s.t < from + dur);
  const wings = log.wings.filter((w) => inWin(w.t));
  const knocks = log.knocks.filter((k) => inWin(k.t));
  const driving = rumble.some((s) => s.speed > 0.4);
  if (!events.length && !driving && !wings.length && !knocks.length) return null;

  const sr = o.sampleRate, n = Math.ceil(dur * sr);
  const out = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
  if (events.length) {
    const buf = await renderOffline(events, dur, { sampleRate: sr, spacing: FLAP_SPACING_S, spacingJitter: FLAP_SPACING_JITTER_S, falloff: FLAP_FALLOFF_M, groupWindow: 0.5, volume: o.volume, flap: FLAP_PRESETS.warm });
    for (let c = 0; c < 2; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(0, n));
  }
  if (driving || wings.length || knocks.length) {
    const ctx = new OfflineAudioContext(2, n, sr);
    const master = ctx.createGain(); master.gain.value = CHAIN_GAIN * o.volume; master.connect(ctx.destination);
    if (driving) {
      const r = new Rumble(ctx, master);
      r.set(0, 0);
      for (const s of rumble) r.set(s.speed, Math.max(0, s.t - from));
    }
    for (const w of wings) playWings(ctx, master, { seed: w.seed, gain: w.gain, pan: w.pan, when: w.t - from });
    for (const k of knocks) playKnock(ctx, master, { seed: k.seed, strength: k.strength, pan: k.pan, when: k.t - from });
    const extra = await ctx.startRendering();
    for (let c = 0; c < 2; c++) { const d = out.getChannelData(c), e = extra.getChannelData(c); for (let i = 0; i < n; i++) d[i] = d[i]! + e[i]!; }
  }
  return out;
}

/** The music stem of the window: the score the sequencer plays live, with the temple bells that rang. */
export async function renderMusicStem(log: AudioLog, dur: number, from: number, o: MixOptions): Promise<AudioBuffer> {
  const score = scoreFor(o.seed, from + dur, nightFromLog(log), log.bells);
  return renderScoreOffline(score, dur, { sampleRate: o.sampleRate, from });
}

export interface StemResult { sampleRate: number; duration: number; from: number; flapCount: number; knocks: { t: number; strength: number }[]; paperWavB64: string | null; musicWavB64: string | null }

/** What the capture script asks the page for: both stems as base64 16-bit WAVs. */
export async function renderStems(log: AudioLog, dur: number, from: number, o: MixOptions): Promise<StemResult> {
  const paper = await renderPaperStem(log, dur, from, o);
  const music = await renderMusicStem(log, dur, from, o);
  return {
    sampleRate: o.sampleRate, duration: dur, from,
    flapCount: log.events.filter((e) => e.kind === 'flap' && e.t >= from && e.t < from + dur).length,
    knocks: log.knocks.filter((k) => k.t >= from && k.t < from + dur).map((k) => ({ t: k.t - from, strength: k.strength })),
    paperWavB64: paper ? b64(encodeWav16(paper)) : null,
    musicWavB64: b64(encodeWav16(music)),
  };
}
