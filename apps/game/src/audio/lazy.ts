import type * as THREE from 'three';
import type { AudioFrame, AudioState, GameAudio } from './Audio.ts';

/** Bell sources of the loaded tiles (the `TempleSources` of Audio.ts). */
export interface Temples { all: THREE.Vector3[]; sync(tiles: Iterable<{ id: string; buildings?: THREE.Mesh[] | undefined }>): void }
/** What the module that holds the sound code offers; it is fetched on the first gesture. */
export interface AudioModule { create(): Pick<GameAudio, 'state' | 'start' | 'toggleMute' | 'update'>; temples(): Temples }
export type AudioLoader = () => Promise<AudioModule>;

const initial = (): AudioState => ({ started: false, muted: false, loaded: 0, ambience: 'traffic', weights: { market: 0, traffic: 1, wind: 0 }, bellIn: 30, bells: 0 });

/** The six sound files cost nothing until the first key or pointer press, and the sound code only a short fetch after the first frame: this stands in for the game's audio until then. */
export class LazyAudio {
  private real?: Pick<GameAudio, 'state' | 'start' | 'toggleMute' | 'update'>;
  private bells?: Temples;
  private loading?: Promise<void>;
  private starting?: Promise<void>;
  private pending = initial();

  constructor(private load: AudioLoader) {}

  get state(): AudioState { return this.real?.state ?? this.pending; }
  /** Bell sources of the loaded tiles; empty until audio is there. */
  get temples(): readonly THREE.Vector3[] { return this.bells?.all ?? []; }

  /** Load and start on the first pointer or key press (browsers keep an AudioContext suspended until a gesture). */
  armOnGesture(target: EventTarget = window): void {
    const go = () => { target.removeEventListener('pointerdown', go); target.removeEventListener('keydown', go); void this.start(); };
    target.addEventListener('pointerdown', go);
    target.addEventListener('keydown', go);
  }

  /**
   * Fetch the sound code and build the silent engine (its AudioContext stays suspended, no sound file is requested).
   * Opening an audio device can stall the page for a few hundred ms, so main.ts does this while the player is still
   * reading the first card rather than leaving it to the first key press.
   */
  prepare(): Promise<void> {
    this.loading ??= this.load().then((m) => {
      const real = m.create();
      if (this.pending.muted) real.toggleMute();
      this.real = real;
      this.bells = m.temples();
    });
    return this.loading;
  }

  /** Load the sound files and play: the first gesture. */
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

  update(dt: number, f: AudioFrame): void { this.real?.update(dt, f); }
}
