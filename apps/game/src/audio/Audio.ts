import type * as THREE from 'three';
import type { TileMeta } from '@ktm/schema';
import { FeltPianoPlayer, feltBuffer, scheduleFeltNote, scheduleWarmBell } from '../paper/lib/paper-music.js';
import { prepareFelt } from './felt.ts';
import { FLAP_PRESETS, hashSeed, PaperSound } from '../paper/lib/paper-sound.js';
import { degreeToMidi, ScoreSequencer } from './bhupali.ts';
import { Rumble, playKnock, playWings } from './graphs.ts';
import { BELL_RANGE_M, LifeTimer } from './life.ts';
import { newLog, renderStems, type AudioLog, type StemResult } from './offline.ts';
import { ActionSounds, type ActionSound, FLAP_FALLOFF_M, FLAP_SPACING_JITTER_S, FLAP_SPACING_S, FlapPlanner, FootfallTracker, footSurface, panFor, rumbleLevel, type Gesture } from './paperSfx.ts';
import { nearestSource } from './temples.ts';

export { TEMPLE_STYLE, TempleSources, templeCentroids, nearestSource } from './temples.ts';

type ZoneId = TileMeta['zone'];

/** Seed of the felt piano's timbre, its hall, and the score's phrases: one piece, live and in a capture. */
export const SCORE_SEED = 17;
/** Gain of the paper sounds' master, set so a flap peaks about 18 dB under the piano's loudest note (`docs/runbooks/sound.md`). */
export const PAPER_VOLUME = 1;
const HORN_GAIN = 0.3;
const LOG_CAP = 20000;
/** Every pitch the score can play (the scale ladder from the low Pa to the Sa above), synthesised one per task at start. */
const SCORE_PITCHES = Array.from({ length: 13 }, (_, k) => degreeToMidi(k - 7));

export interface AudioFrame {
  /** The simulation clock in seconds (the capture's fixed clock, or the live loop's accumulated frame time). */
  t: number;
  /** The listener: the hero or the vehicle he drives, and the way the camera looks (radians about +Y, forward = (sin, cos)). */
  position: THREE.Vector3;
  yaw: number;
  zone: ZoneId | undefined;
  driving: boolean;
  speedMs: number;
  temples: readonly THREE.Vector3[];
  horn: boolean;
  /** 0 by day .. 1 at night. */
  night: number;
  /** The walking puppet: its gait phase (a footfall every half turn), whether he is walking on the ground, and whether he stands on built ground. */
  foot?: { phase: number; walking: boolean; onBuilt: boolean };
}

/** A tile or building starting to rise or fold, at a place in the world; it speaks through the flap planner. */
export interface PaperGesture { key: string; up: boolean; x: number; z: number; size: number; delay?: number }

export interface AudioState {
  started: boolean; muted: boolean; loaded: number; night: number;
  flaps: number; steps: number; notes: number; bells: number; wings: number; rumble: number;
  /** Card knocks spoken (doors and crashes), crashes heard, and the strength of the last crash (0 to 1). */
  knocks: number; impacts: number; impact: number;
}

/**
 * The game's sound, all of it paper: flaps for every rise and fold (one per gesture, never closer than 0.6 s), quiet
 * footsteps, a rumble under driving that follows the speed and stops at rest, a felt piano playing a sparse line in
 * Bhupali (slower and quieter at night, with long rests), temple bells and pigeon wings near shrines. Nothing is
 * constant. Silent until `start()` (the first key or pointer press).
 *
 * The same decisions are logged on the simulation clock while the capture hook drives the game (`record`), and
 * `renderStems` plays the log through the same synthesis offline, so a video's sound is the page's sound.
 */
export class GameAudio {
  readonly sfx = new PaperSound({ spacing: FLAP_SPACING_S, spacingJitter: FLAP_SPACING_JITTER_S, falloff: FLAP_FALLOFF_M, volume: PAPER_VOLUME, flap: FLAP_PRESETS.warm });
  readonly music = new FeltPianoPlayer({ bars: [], seed: SCORE_SEED });
  /** Log what happens (the capture hook sets it; a free-running game does not grow a log). */
  record = false;
  readonly log: AudioLog = newLog();
  private planner = new FlapPlanner((f) => { this.speakFlap(f); });
  private actions = new ActionSounds((s) => { this.speakAction(s); });
  private feet = new FootfallTracker();
  private life = new LifeTimer();
  private seq = new ScoreSequencer(SCORE_SEED);
  private pending: { at: number; g: Gesture }[] = [];
  private listener = { x: 0, z: 0, yaw: 0 };
  private t = 0;
  private lastT = 0;
  private night = 0;
  private stepCount = 0;
  private nightAt = -Infinity;
  private rumbleAt = -Infinity;
  private rumbleSet = { speed: -1, at: -Infinity };
  private rumble?: Rumble;
  private horn?: AudioBuffer;
  private hornSrc?: AudioBufferSourceNode;
  private musicT0 = 0;
  private pumpTimer?: ReturnType<typeof setInterval>;
  private starting?: Promise<void>;
  private _state: AudioState = { started: false, muted: false, loaded: 0, night: 0, flaps: 0, steps: 0, notes: 0, bells: 0, wings: 0, rumble: 0, knocks: 0, impacts: 0, impact: 0 };

  constructor(private base = '/audio/') {}

  get state(): AudioState { return this._state; }

  private get live(): boolean { return this._state.started && !this._state.muted; }

  /** Start on the first pointer or key press (browsers keep an AudioContext suspended until a gesture). */
  armOnGesture(target: EventTarget = window): void {
    const go = () => { target.removeEventListener('pointerdown', go); target.removeEventListener('keydown', go); void this.start(); };
    target.addEventListener('pointerdown', go);
    target.addEventListener('keydown', go);
  }

  start(): Promise<void> {
    this.starting ??= this.boot();
    return this.starting;
  }

  /**
   * Open the audio device and build the mixing chains now, while the page loads: opening a device blocks the thread for
   * a tenth of a second, which is better spent under the loading screen than in the middle of a walk. Nothing is
   * audible: the context stays suspended until the first press, and `start` then only has the music to start.
   */
  prime(): void {
    if (this.sfx.ctx) return;
    this.music.unlock(this.sfx.unlock());
  }

  toggleMute(): boolean {
    const m = !this._state.muted;
    this._state.muted = m;
    this.sfx.setMuted(m);
    this.music.setMuted(m);
    if (m) { try { this.hornSrc?.stop(); } catch { /* already ended */ } }
    return m;
  }

  private async boot(): Promise<void> {
    const ctx = this.sfx.unlock();
    this.music.unlock(ctx);
    const master = this.music.chain!.master.gain;
    master.value = 0.0001; // the piano comes in over a few seconds
    if (!this._state.muted) master.setTargetAtTime(this.music.score.gain, ctx.currentTime, 1.6);
    this.rumble = new Rumble(ctx, this.sfx.chain.bus);
    await ctx.resume();
    await this.loadAssets(ctx);
    this.musicT0 = ctx.currentTime + 0.3;
    this.pumpTimer = setInterval(() => { this.pump(); }, 400);
    this._state.started = true;
    this.pump();
  }

  private assets?: Promise<void>;
  /**
   * What the start needs that is not a sound yet: the score's pitches (synthesised in a worker) and the horn's file, decoded. Done once, whichever
   * comes first, `warm` (under the loading screen) or the first press, so the first press has the music to start and nothing to make.
   */
  private loadAssets(ctx: AudioContext): Promise<void> {
    return (this.assets ??= (async () => {
      // the score's pitches: synthesised in a worker; a pitch it could not give is made here, one per task, so the first phrase does not stall the page
      const rest = await prepareFelt(ctx, this.music.cache, SCORE_PITCHES, SCORE_SEED);
      for (const midi of rest) { feltBuffer(ctx, this.music.cache, midi, { seed: SCORE_SEED }); await new Promise((r) => setTimeout(r, 0)); }
      try {
        const res = await fetch(`${this.base}horn.mp3`);
        this.horn = await ctx.decodeAudioData(await res.arrayBuffer());
        this._state.loaded = 1;
      } catch (e) { console.warn(`audio horn.mp3: ${e instanceof Error ? e.message : String(e)}`); }
    })());
  }

  /** Make the start's sound assets now, silently (the device is opened first; nothing plays until the first press). */
  async warm(): Promise<void> {
    this.prime();
    await this.loadAssets(this.sfx.ctx!);
  }

  /** Schedule the next ~2 s of the score on the audio clock. */
  private pump(): void {
    const ctx = this.sfx.ctx, bus = this.music.chain?.bus;
    if (!ctx || !bus) return;
    for (const n of this.seq.take(ctx.currentTime - this.musicT0 + 2, () => this.night)) {
      scheduleFeltNote(ctx, bus, this.music.cache, n.midi, n.vel, this.musicT0 + n.t, { seed: SCORE_SEED, pan: n.pan });
      this._state.notes++;
    }
  }

  /** Back to t = 0: the capture hook's restart. Forgets the log, the flap window, the footfalls and the score's place. */
  restart(listener?: { x: number; z: number; yaw: number }): void {
    this.t = 0; this.lastT = 0; this.nightAt = -Infinity; this.rumbleAt = -Infinity; this.rumbleSet = { speed: -1, at: -Infinity };
    this.pending.length = 0;
    this.planner.reset(); this.feet.reset(); this.actions.reset();
    this.life = new LifeTimer();
    this.stepCount = 0;
    const l = this.log; l.events.length = 0; l.rumble.length = 0; l.bells.length = 0; l.wings.length = 0; l.knocks.length = 0; l.night.length = 0;
    if (listener) this.listener = { ...listener };
  }

  /** A tile or building starts to rise or fold: one flap for the gesture, if it wins its step. */
  gesture(g: PaperGesture): void {
    const d = Math.hypot(g.x - this.listener.x, g.z - this.listener.z);
    this.pending.push({
      at: this.t + (g.delay ?? 0),
      g: { size: g.size, up: g.up, pan: panFor(this.listener.x, this.listener.z, this.listener.yaw, g.x, g.z), distance: d, key: g.key, seed: hashSeed('tile', g.key) },
    });
  }

  /** E at a vehicle: a flap and a soft knock (one per press; none for a second press within 0.6 s). */
  door(kind: 'enter' | 'exit'): void { this.actions.door(kind); }

  /** The driven vehicle hit something: a card knock whose level follows the strength (0 to 1); bumps that follow do not stack. */
  impact(strength: number): void { this.actions.impact(strength); }

  private speakAction(a: ActionSound): void {
    const s = this._state, ctx = this.sfx.ctx;
    s.knocks++;
    if (a.kind === 'impact') { s.impacts++; s.impact = a.strength; }
    else {
      const flap = { size: 0.3, up: a.kind === 'enter', pan: 0, distance: 0, seed: a.seed, key: `door-${a.kind}` };
      this.push(this.log.events, { t: a.t, kind: 'flap', ...flap });
      if (this.live) this.sfx.flap(flap);
    }
    // the knock lands a moment after the flap of a door (the door shuts after it swings), at once for a crash
    const delay = a.kind === 'impact' ? 0 : 0.09;
    this.push(this.log.knocks, { t: a.t + delay, seed: a.seed, strength: a.strength, pan: 0 });
    if (this.live && ctx) playKnock(ctx, this.sfx.chain.bus, { seed: a.seed, strength: a.strength, pan: 0, when: ctx.currentTime + 0.01 + delay });
  }

  private push<T>(arr: T[], v: T): void { if (this.record && arr.length < LOG_CAP) arr.push(v); }

  private speakFlap(f: Gesture & { t: number }): void {
    this._state.flaps++;
    this.push(this.log.events, { t: f.t, kind: 'flap', size: f.size, up: f.up, pan: f.pan, distance: f.distance, seed: f.seed, key: f.key });
    if (this.live) this.sfx.flap({ size: f.size, up: f.up, pan: f.pan, distance: f.distance, seed: f.seed, key: f.key });
  }

  private step(foot: 0 | 1, surface: string): void {
    this._state.steps++;
    const seed = hashSeed('step', this.stepCount++);
    this.push(this.log.events, { t: this.t, kind: 'step', surface, foot, pan: 0, seed });
    if (this.live) this.sfx.step({ surface, foot, seed });
  }

  /** Once per game tick, with the simulation clock. */
  update(f: AudioFrame): void {
    const s = this._state;
    const dt = Math.min(1, Math.max(0, f.t - this.lastT));
    this.lastT = f.t; this.t = f.t; this.night = f.night; s.night = f.night;
    this.listener = { x: f.position.x, z: f.position.z, yaw: f.yaw };
    if (this.record && f.t - this.nightAt >= 1) { this.nightAt = f.t; this.push(this.log.night, { t: f.t, night: f.night }); }

    // flaps: the gestures that are due this step go to the planner, which voices at most one
    if (this.pending.length > 0) {
      const due = this.pending.filter((p) => p.at <= f.t);
      if (due.length > 0) { this.pending = this.pending.filter((p) => p.at > f.t); for (const p of due) this.planner.add(p.g); }
    }
    this.planner.flush(f.t);
    this.actions.flush(f.t);

    // footsteps, one per half turn of the gait phase, on the surface under him
    if (f.foot) for (const foot of this.feet.update(f.foot.phase, f.foot.walking && !f.driving)) this.step(foot, footSurface(f.zone, f.foot.onBuilt));

    // the rumble under driving: it follows the speed and is silent at rest
    const speed = f.driving ? Math.abs(f.speedMs) : 0;
    s.rumble = rumbleLevel(speed);
    if (this.record && f.t - this.rumbleAt >= 0.1) { this.rumbleAt = f.t; this.push(this.log.rumble, { t: f.t, speed }); }
    const ctx = this.sfx.ctx;
    if (ctx && this.rumble && (Math.abs(speed - this.rumbleSet.speed) > 0.4 || (f.t - this.rumbleSet.at > 0.5 && speed !== this.rumbleSet.speed))) {
      this.rumbleSet = { speed, at: f.t };
      this.rumble.set(speed, ctx.currentTime, s.muted);
    }
    if (f.horn && f.driving && ctx && this.horn && this.live) this.honk(ctx);

    // life: a bell now and then, pigeons from a temple roof, near a temple only
    const src = nearestSource(f.position, f.temples, BELL_RANGE_M);
    const near = src ? Math.hypot(src.x - f.position.x, src.z - f.position.z) : undefined;
    for (const e of this.life.tick(dt, near, f.night)) {
      const pan = src ? panFor(f.position.x, f.position.z, f.yaw, src.x, src.z) : 0;
      if (e.kind === 'bell') {
        s.bells++;
        this.push(this.log.bells, { t: f.t, midi: e.midi, vel: e.vel, pan, kind: 'bell', dur: 4.2 });
        if (this.live && ctx && this.music.chain) scheduleWarmBell(ctx, this.music.chain.bus, e.midi, ctx.currentTime + 0.03, { vel: e.vel, pan, dur: 4.2 });
      } else {
        s.wings++;
        this.push(this.log.wings, { t: f.t, seed: e.seed, gain: e.gain, pan });
        if (this.live && ctx) playWings(ctx, this.sfx.chain.bus, { seed: e.seed, gain: e.gain, pan, when: ctx.currentTime + 0.03 });
      }
    }
  }

  private honk(ctx: AudioContext): void {
    try { this.hornSrc?.stop(); } catch { /* already ended */ }
    const src = ctx.createBufferSource(); src.buffer = this.horn!;
    const g = ctx.createGain(); g.gain.value = HORN_GAIN;
    src.connect(g); g.connect(ctx.destination);
    src.start();
    this.hornSrc = src;
  }

  /** Both stems of the window [from, from + seconds) of the logged run, for the capture script. */
  renderStems(seconds: number, from = 0): Promise<StemResult> {
    return renderStems(this.log, Math.max(0.25, seconds), Math.max(0, from), { sampleRate: 48000, volume: PAPER_VOLUME, seed: SCORE_SEED });
  }

  dispose(): void {
    if (this.pumpTimer) clearInterval(this.pumpTimer);
    this.music.stop();
  }
}
