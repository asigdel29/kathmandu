/**
 * The main thread's side of the print worker: ask for the prints of a build, get the record back (undefined where
 * there is no worker or it failed, in which case the caller builds and prints on the spot as before).
 */
import type { PrintReply, PrintRequest } from './printWorker.ts';
import { jobKey, type PrintJob } from './jobs.ts';
import { nextFrame } from '../../frame.ts';
import { prepaint, replayPrints, type PrintRecord, type ReplayStats } from './replay.ts';

/** Milliseconds a frame spends copying the worker's pictures onto canvases (the next picture waits for the next frame). */
const PREPAINT_SLICE_MS = 3;

export interface PrintTotals { jobs: number; workerMs: number; hit: number; miss: number; failed: number }

class PrintService {
  private pool: Worker[] | undefined;
  private next = 1;
  private turn = 0;
  private pending = new Map<number, (r: PrintReply) => void>();
  private inflight = new Map<string, Promise<PrintRecord[] | undefined>>();
  readonly totals: PrintTotals = { jobs: 0, workerMs: 0, hit: 0, miss: 0, failed: 0 };
  /** Off for tests and captures: every print is then drawn on the spot, exactly as before. */
  enabled = true;

  private workers(): Worker[] {
    if (this.pool) return this.pool;
    this.pool = [];
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return this.pool;
    const count = Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 2) - 1));
    try {
      for (let i = 0; i < count; i++) {
        const w = new Worker(new URL('./printWorker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<PrintReply>) => { const done = this.pending.get(e.data.id); this.pending.delete(e.data.id); done?.(e.data); };
        w.onerror = () => { for (const x of this.pool ?? []) x.terminate(); this.pool = []; const stuck = [...this.pending.values()]; this.pending.clear(); for (const f of stuck) f({ id: -1, ms: 0, error: 'worker failed' }); };
        this.pool.push(w);
      }
    } catch { this.pool = []; }
    return this.pool;
  }

  /** Whether prints can be made off the main thread at all here. */
  get available(): boolean { return this.enabled && this.workers().length > 0; }

  /**
   * The record of a build's prints, drawn in a worker. One caller consumes it (the pictures are released once replayed);
   * asking again for a build that is still in flight returns the same record, so ask once per build.
   */
  prepare(job: PrintJob): Promise<PrintRecord[] | undefined> {
    const pool = this.available ? this.pool! : [];
    if (!pool.length) return Promise.resolve(undefined);
    const key = jobKey(job);
    const have = this.inflight.get(key);
    if (have) return have;
    const w = pool[this.turn++ % pool.length]!;
    const id = this.next++;
    const p = new Promise<PrintRecord[] | undefined>((resolve) => {
      this.pending.set(id, (r) => {
        this.inflight.delete(key);
        if (r.records) { this.totals.jobs++; this.totals.workerMs += r.ms; void this.warm(r.records).then(() => resolve(r.records)); } else { this.totals.failed++; console.warn(`prints: ${r.error ?? 'failed'}`); resolve(undefined); }
      });
      w.postMessage({ id, job } satisfies PrintRequest);
    });
    this.inflight.set(key, p);
    return p;
  }

  /** The pictures of a record put on canvases a few at a time, a frame apart: the build that replays them then only assembles. */
  private async warm(records: PrintRecord[]): Promise<void> {
    let t0 = performance.now();
    for (const r of records) {
      prepaint(r);
      if (performance.now() - t0 > PREPAINT_SLICE_MS) { await nextFrame(); t0 = performance.now(); }
    }
  }

  /** Run a build with a record answering its prints; counts what was answered. */
  replay<T>(records: readonly PrintRecord[], build: () => T, keep = false): { result: T; stats: ReplayStats } {
    const out = replayPrints(records, build, undefined, keep);
    this.totals.hit += out.stats.hit; this.totals.miss += out.stats.miss;
    return out;
  }
}

export const prints = new PrintService();
