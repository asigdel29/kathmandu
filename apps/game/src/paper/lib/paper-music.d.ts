// Type declarations for the vendored paper-music.js (the kit itself is plain ESM JavaScript, kept unchanged).
export interface ScoreEvent { t: number; midi: number; vel?: number; pan?: number; kind?: 'piano' | 'harp' | 'bell'; dur?: number }
export interface Score {
  bpm?: number; bars?: unknown[]; notes?: ScoreEvent[]; flourishes?: unknown[]; bells?: unknown[];
  gain?: number; dry?: number; wet?: number; reverbDuration?: number; seed?: number; startOffset?: number; fadeIn?: number; fadeOut?: number;
}
export function midiToHz(midi: number): number;
export function makeHallIR(ctx: BaseAudioContext, o?: { duration?: number; seed?: number; preDelay?: number; lpHz?: number }): AudioBuffer;
export function synthFeltPiano(midi: number, seed?: number, sampleRate?: number, o?: { duration?: number | null; warmth?: number }): Float32Array;
export function feltBuffer(ctx: BaseAudioContext, cache: Map<unknown, unknown>, midi: number, o?: { seed?: number; duration?: number | null; warmth?: number }): AudioBuffer;
export function scheduleFeltNote(ctx: BaseAudioContext, dest: AudioNode, cache: Map<unknown, unknown>, midi: number, vel?: number, when?: number, o?: { seed?: number; pan?: number; duration?: number | null; warmth?: number }): AudioBufferSourceNode;
export function scheduleWarmBell(ctx: BaseAudioContext, dest: AudioNode, midi: number, when?: number, o?: { vel?: number; pan?: number; dur?: number }): void;
export function renderScoreOffline(score?: Score, durationSec?: number, o?: { sampleRate?: number; from?: number }): Promise<AudioBuffer>;
export class FeltPianoPlayer {
  constructor(score?: Score);
  ctx: AudioContext | null;
  chain: { bus: GainNode; master: GainNode } | null;
  cache: Map<unknown, unknown>;
  score: Score & { gain: number; seed: number };
  muted: boolean;
  unlock(sharedCtx?: AudioContext | null): AudioContext;
  setMuted(m: boolean): void;
  stop(): void;
}
