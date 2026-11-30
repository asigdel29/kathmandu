// Type declarations for the vendored paper-sound.js (the kit itself is plain ESM JavaScript, kept unchanged).
export interface FlapVoicing { [key: string]: number }
export const FLAP: FlapVoicing;
export const FLAP_PRESETS: { warm: FlapVoicing; crisp: FlapVoicing; soft: FlapVoicing };
export interface SurfaceSpec {
  bedHz: number; bedQ: number; bedGain: number; resHz: [number, number]; resQ: [number, number];
  grain: number; scuffs: number; lpHz: number; knock: number; gain: number;
}
export const SURFACES: Record<string, SurfaceSpec>;
export function hashSeed(...parts: (string | number)[]): number;
export function noiseGen(seed: number): () => number;
export function grain(buf: Float32Array, sr: number, noise: () => number, t: number, amp: number, tau: number): void;
export function finish(out: Float32Array, sr: number, o: { attack: number; tailFrom: number; peakWithin?: number }): Float32Array;
export class Biquad {
  constructor(type: 'lp' | 'hp' | 'bp', f: number, q: number, sr: number);
  run(x: number): number;
}
export interface FlapEvent { size?: number; up?: boolean; pan?: number; distance?: number; seed?: number | null; key?: string | number | null; t?: number }
export interface StepEvent { surface?: string; foot?: number; pan?: number; seed?: number | null }
export interface PaperSoundOptions { spacing?: number; spacingJitter?: number; maxVoices?: number; falloff?: number; volume?: number; groupWindow?: number; flap?: FlapVoicing }
export class PaperSound {
  constructor(o?: PaperSoundOptions);
  ctx: AudioContext | null;
  chain: { bus: GainNode; master: GainNode };
  muted: boolean;
  unlock(): AudioContext;
  setMuted(m: boolean): void;
  flap(e?: FlapEvent): boolean;
  step(e?: StepEvent): boolean;
}
export function synthFlap(o: { size?: number; up?: boolean; pitch?: number; dur?: number; seed?: number; air?: number; sr?: number }, F?: FlapVoicing): Float32Array;
export function flapParams(o: { size?: number; up?: boolean; seed?: number; lastSt?: number | null }, F?: FlapVoicing): { st: number; pitch: number; dur: number; level: number; synthSeed: number };
export function synthStep(o?: { surface?: string; foot?: number; seed?: number; sr?: number }): { buf: Float32Array; level: number };
export function createFlapCollector(sfx: ((ev: FlapEvent & { t?: number }) => void) | { flap(e: FlapEvent): boolean | void }, o?: { falloff?: number; groupWindow?: number }): {
  add(ev: FlapEvent): void; flush(t?: number | null): FlapEvent | null; reset(): void;
};
export interface OfflineEvent { t: number; kind: 'flap' | 'step'; [key: string]: unknown }
export function renderOffline(events: OfflineEvent[], duration: number, o?: { sampleRate?: number; spacing?: number; spacingJitter?: number; falloff?: number; groupWindow?: number; volume?: number; flap?: FlapVoicing }): Promise<AudioBuffer>;
export function encodeWav16(b: AudioBuffer | { numberOfChannels: number; length: number; sampleRate: number; channels: Float32Array[] }): Uint8Array;
