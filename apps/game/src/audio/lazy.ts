import type * as THREE from 'three';
import type { AudioFrame, AudioState, GameAudio, PaperGesture } from './Audio.ts';

/** Bell sources of the loaded tiles (the `TempleSources` of temples.ts). */
export interface Temples { all: THREE.Vector3[]; sync(tiles: Iterable<{ id: string; buildings?: THREE.Mesh[] | undefined }>): void }
/** The part of the game's sound the page drives. */
export type AudioEngine = Pick<GameAudio, 'state' | 'record' | 'start' | 'prime' | 'warm' | 'toggleMute' | 'gesture' | 'update' | 'restart' | 'renderStems' | 'door' | 'impact'>;
/** What the module that holds the sound code offers; it is fetched on the first gesture. */
export interface AudioModule { create(): AudioEngine; temples(): Temples }
export type AudioLoader = () => Promise<AudioModule>;

const initial = (): AudioState => ({ started: false, muted: false, loaded: 0, night: 0, flaps: 0, steps: 0, notes: 0, bells: 0, wings: 0, rumble: 0, knocks: 0, impacts: 0, impact: 0 });

/**
 * The sound code (the synthesis, the score, the offline mix) is not needed to draw the city. This stands in for the
 * game's audio until the first key or pointer press loads it; nothing is audible before that press anyway, so what the
 * page reports in between (flaps for rising tiles, footfalls, frames) is dropped.
 */
export class LazyAudio {
  private real?: AudioEngine;
  private bells?: Temples;
  private loading?: Promise<void>;
  private starting?: Promise<void>;
  private pending = initial();
  private wantRecord = false;
  private wantRestart?: { x: number; z: number; yaw: number } | 'now';

  constructor(private load: AudioLoader) {}

  get state(): AudioState { return this.real?.state ?? this.pending; }
  /** Bell sources of the loaded tiles; empty until audio is there. */
  get temples(): readonly THREE.Vector3[] { return this.bells?.all ?? []; }

  /** The capture hook logs what the sound decides; held until the engine is there. */
  get record(): boolean { return this.real?.record ?? this.wantRecord; }
  set record(v: boolean) { this.wantRecord = v; if (this.real) this.real.record = v; }

  /** Load and start on the first pointer or key press (browsers keep an AudioContext suspended until a gesture). */
  armOnGesture(target: EventTarget = window): void {
    const go = () => { target.removeEventListener('pointerdown', go); target.removeEventListener('keydown', go); void this.start(); };
    target.addEventListener('pointerdown', go);
    target.addEventListener('keydown', go);
  }

  /** Fetch the sound code and build the engine (silent: no device opened, no file requested until `start`). */
  prepare(): Promise<void> {
    this.loading ??= this.load().then((m) => {
      const real = m.create();
      if (this.pending.muted) real.toggleMute();
      real.record = this.wantRecord;
      if (this.wantRestart) real.restart(this.wantRestart === 'now' ? undefined : this.wantRestart);
      this.real = real;
      this.bells = m.temples();
    });
    return this.loading;
  }

  /** Load the sound code and open the audio device, silently, ahead of the first gesture (see `GameAudio.prime`). */
  prime(): Promise<void> {
    return this.prepare().then(() => this.real!.prime());
  }

  /** Load the sound code, open the device and make the start's sound assets (the score's pitches, the horn), all silent: what the loading screen waits for. */
  warm(): Promise<void> {
    return this.prepare().then(() => this.real!.warm());
  }

  /** Load the sound code if it is not there yet, then start playing: the first gesture. */
  start(): Promise<void> {
    this.starting ??= this.prepare().then(() => this.real!.start());
    return this.starting;
  }

  toggleMute(): boolean {
    if (this.real) return this.real.toggleMute();
    this.pending.muted = !this.pending.muted;
    return this.pending.muted;
  }

  syncTemples(tiles: Iterable<{ id: string; buildings?: THREE.Mesh[] | undefined }>): void { this.bells?.sync(tiles); }

  gesture(g: PaperGesture): void { this.real?.gesture(g); }

  update(f: AudioFrame): void { this.real?.update(f); }

  /** E at a vehicle (dropped before the sound code is there: nothing is audible then). */
  door(kind: 'enter' | 'exit'): void { this.real?.door(kind); }

  /** A crash of the driven vehicle (dropped before the sound code is there). */
  impact(strength: number): void { this.real?.impact(strength); }

  /** Back to t = 0 (the capture hook's restart). */
  restart(listener?: { x: number; z: number; yaw: number }): void {
    if (this.real) this.real.restart(listener); else this.wantRestart = listener ?? 'now';
  }

  async renderStems(seconds: number, from = 0): ReturnType<AudioEngine['renderStems']> {
    await this.prepare();
    return this.real!.renderStems(seconds, from);
  }
}
