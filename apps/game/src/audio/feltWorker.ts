/** Synthesises felt-piano notes off the main thread (see felt.ts). */
import { synthFeltPiano } from '../paper/lib/paper-music.js';

export interface FeltRequest { midis: number[]; seed: number; sampleRate: number }
export interface FeltReply { notes: Record<number, Float32Array> }

const scope = self as unknown as { onmessage: ((e: MessageEvent<FeltRequest>) => void) | null; postMessage(m: FeltReply, transfer: ArrayBuffer[]): void };

scope.onmessage = (e) => {
  const { midis, seed, sampleRate } = e.data;
  const notes: Record<number, Float32Array> = {};
  for (const m of midis) notes[m] = synthFeltPiano(m, seed, sampleRate, { duration: null, warmth: 1 });
  scope.postMessage({ notes }, Object.values(notes).map((a) => a.buffer as ArrayBuffer));
};
