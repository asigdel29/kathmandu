/**
 * Web Audio graphs for the sounds that are not one-shot flaps: the rumble under driving and the pigeons' wings. The live
 * engine builds them on its context; the offline render builds the same graphs on an OfflineAudioContext, so a
 * capture's paper stem is made of the same parts as the page.
 */
import { RUMBLE_GAIN, rumbleCutoff, rumbleLevel, rumbleSource, synthKnock, synthWings, WINGS_LEVEL } from './paperSfx.ts';

/** A looping bed of lumpy low-passed noise whose loudness and corner follow the speed; at rest it is silent. */
export class Rumble {
  private gain: GainNode;
  private lp: BiquadFilterNode;
  private src: AudioBufferSourceNode;
  constructor(ctx: BaseAudioContext, dest: AudioNode) {
    const pcm = rumbleSource(ctx.sampleRate);
    const buf = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
    buf.getChannelData(0).set(pcm);
    this.src = ctx.createBufferSource();
    this.src.buffer = buf; this.src.loop = true;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.6; this.lp.frequency.value = rumbleCutoff(0);
    // a second pole: the rumble has no air in it
    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.Q.value = 0.6; lp2.frequency.value = 700;
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.src.connect(this.lp); this.lp.connect(lp2); lp2.connect(this.gain); this.gain.connect(dest);
    this.src.start(0);
  }
  /** Follow `speedMs` from `at` (context seconds); `silent` holds it at nothing (muted). */
  set(speedMs: number, at: number, silent = false): void {
    const level = silent ? 0 : rumbleLevel(speedMs);
    this.gain.gain.setTargetAtTime(level * RUMBLE_GAIN, at, level === 0 ? 0.08 : 0.2);
    this.lp.frequency.setTargetAtTime(rumbleCutoff(speedMs), at, 0.2);
  }
}

/** Cache of wing buffers per context (a flock is synthesised once per seed). */
const wingCache = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();

/** Pigeons taking off at `when` (context seconds), through a pan and a level, into `dest`. */
export function playWings(ctx: BaseAudioContext, dest: AudioNode, o: { seed: number; gain: number; pan: number; when: number }): void {
  let cache = wingCache.get(ctx);
  if (!cache) { cache = new Map(); wingCache.set(ctx, cache); }
  let buf = cache.get(o.seed);
  if (!buf) {
    const { buf: pcm } = synthWings({ seed: o.seed, sr: ctx.sampleRate });
    buf = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
    buf.getChannelData(0).set(pcm);
    cache.set(o.seed, buf);
  }
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = WINGS_LEVEL * o.gain;
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)) * 0.5;
  src.connect(g); g.connect(p); p.connect(dest);
  src.start(Math.max(0, o.when));
}

/** A card knock (a door, a crash) at `when` (context seconds), its level following the strength, into `dest`. */
export function playKnock(ctx: BaseAudioContext, dest: AudioNode, o: { seed: number; strength: number; pan: number; when: number }): void {
  const { buf: pcm, level } = synthKnock({ strength: o.strength, seed: o.seed, sr: ctx.sampleRate });
  const buf = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
  buf.getChannelData(0).set(pcm);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = level;
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)) * 0.5;
  src.connect(g); g.connect(p); p.connect(dest);
  src.start(Math.max(0, o.when));
}
