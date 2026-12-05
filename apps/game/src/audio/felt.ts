/**
 * The felt-piano notes of the score, synthesised off the main thread. One note is about 50 ms of arithmetic, so the
 * thirteen of the score's first phrase on the main thread are thirteen long tasks; here a worker works the samples
 * out and the main thread only wraps them in AudioBuffers and files them where `feltBuffer` looks.
 */
import type { FeltReply, FeltRequest } from './feltWorker.ts';

/** The key `feltBuffer` files a default-length, default-warmth note under. */
export const feltKey = (midi: number, seed: number): string => `${midi}|nat|1|${seed}`;

interface Ctx { sampleRate: number; createBuffer(channels: number, length: number, rate: number): AudioBuffer }

/**
 * Put the notes `midis` of the score with `seed` into `cache`, synthesised in a worker. Resolves to the pitches the
 * worker could not give (none when it did, all of them when there is no worker), which the caller then makes itself.
 */
export async function prepareFelt(ctx: Ctx, cache: Map<unknown, unknown>, midis: readonly number[], seed: number): Promise<number[]> {
  const want = midis.filter((m) => !cache.has(feltKey(m, seed)));
  if (!want.length || typeof Worker === 'undefined') return want;
  let worker: Worker;
  try { worker = new Worker(new URL('./feltWorker.ts', import.meta.url), { type: 'module' }); } catch { return want; }
  try {
    const replies = await new Promise<FeltReply>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<FeltReply>) => resolve(e.data);
      worker.onerror = (e) => reject(new Error(e.message));
      worker.postMessage({ midis: want, seed, sampleRate: ctx.sampleRate } satisfies FeltRequest);
    });
    const missing: number[] = [];
    for (const m of want) {
      const pcm = replies.notes[m];
      if (!pcm) { missing.push(m); continue; }
      const ab = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
      ab.getChannelData(0).set(pcm);
      cache.set(feltKey(m, seed), ab);
    }
    return missing;
  } catch {
    return want;
  } finally {
    worker.terminate();
  }
}
