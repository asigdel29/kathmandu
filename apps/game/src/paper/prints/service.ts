/**
 * The main thread's side of the print worker: ask for the prints of a build, get the record back (undefined where
 * there is no worker or it failed, in which case the caller builds and prints on the spot as before).
 */
import type { PrintReply, PrintRequest } from './printWorker.ts';
import { jobKey, type PrintJob, type Share } from './jobs.ts';
import { paceByFrame } from '../../frame.ts';
import { behindTheScreen, poolSize } from '../../boot/width.ts';
import { readbackIsSlow } from '../lib/paperkit-2d.js';
import { prepaint, releasePrints, replayPrints, type PrintRecord, type ReplayStats } from './replay.ts';

/** Milliseconds a frame spends copying the worker's pictures onto canvases (the next picture waits for the next frame). */
const PREPAINT_SLICE_MS = 3;
/** Behind the loading screen no frame is waiting: the copying goes in longer slices, each on a task of its own. */
const PREPAINT_SLICE_BEHIND_MS = 24;
/** Jobs a worker holds at once: the one it draws and the next, so that it never waits for the main thread (busy building) to hand it work. */
const PER_WORKER = 2;

/** The most shares a job's prints are drawn in: every share builds the whole job, so more of them gain less and less. */
const MAX_SHARES = 4;

/** A job a worker has had this long without an answer is taken for lost (ms of a visible page): the worker is replaced and the build draws its own cards. */
export const PRINT_LIMIT_MS = 120_000;
/** How often the age of such a job is counted. A page that was frozen counts one tick on its return, not the time away. */
const TICK_MS = 1000;

/** A job's place in the queue. The player's own figure is first: it takes under a second and he is the one looked at. Then the walls and roofs, which the
 * tiles of the first view cannot stand without. Then the longer a job runs, the earlier it goes (a hero or the airfield's terminals take seconds, a prop a
 * tenth of one). */
const weight = (j: PrintJob): number => (j.kind === 'puppet' && j.puppet === 'hero' ? 4 : j.kind === 'facades' || j.kind === 'roofs' ? 3 : j.kind === 'hero' || j.kind === 'terminals' ? 2 : j.kind === 'vehicle' ? 1 : 0);

const nextTask = (): Promise<void> => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

/** What the workers did: jobs, the time they spent, replays answered from a record or drawn on the spot, failures; and, by kind of job (which prints the loading waits for), how many, how long and when (page ms) the first and the last came in. */
export interface PrintTotals { jobs: number; workerMs: number; megapixels: number; cached: number; stored: number; hit: number; miss: number; failed: number; byKind: Record<string, { n: number; ms: number; first: number; last: number }> }

class PrintService {
  private pool: Worker[] | undefined;
  private next = 1;
  private pending = new Map<number, (r: PrintReply) => void>();
  /** Jobs not yet given to a worker, in the order they were asked for: the next idle worker takes the first (a job never waits behind a long one while another worker is free). */
  private queue: PrintRequest[] = [];
  /** Jobs each worker holds. */
  private held = new Map<Worker, Set<number>>();
  /** The jobs held that take seconds: nothing is given to wait behind one. */
  private long = new Set<number>();
  /** The jobs held that are shares of one. They leave a worker free, for the player's figure and the walls. */
  private sharing = new Set<number>();
  private inflight = new Map<string, Promise<PrintRecord[] | undefined>>();
  readonly totals: PrintTotals = { jobs: 0, workerMs: 0, megapixels: 0, cached: 0, stored: 0, hit: 0, miss: 0, failed: 0, byKind: {} };
  /** Off for tests and captures: every print is then drawn on the spot, exactly as before. */
  enabled = true;
  /** Whether the workers read and keep what they draw (the page's `?nostore` draws every print fresh). */
  keep = typeof location === 'undefined' || !new URLSearchParams(location.search).has('nostore');

  private workers(): Worker[] {
    if (this.pool) return this.pool;
    this.pool = [];
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return this.pool;
    const count = poolSize(2, 10);
    try {
      for (let i = 0; i < count; i++) this.pool.push(this.spawn());
    } catch { this.pool = []; }
    return this.pool;
  }

  /** One print worker, wired to the queue. */
  private spawn(): Worker {
    const w = new Worker(new URL('./printWorker.ts', import.meta.url), { type: 'module' });
    this.held.set(w, new Set());
    w.onmessage = (e: MessageEvent<PrintReply>) => {
      if (e.data.stored) { this.totals.stored++; return; } // a job kept for the next visit (the job itself was answered already)
      const done = this.pending.get(e.data.id), held = this.held.get(w);
      this.pending.delete(e.data.id); this.long.delete(e.data.id); this.sharing.delete(e.data.id);
      const wasFirst = held?.values().next().value === e.data.id;
      held?.delete(e.data.id);
      const next = held?.values().next().value;
      if (wasFirst && next !== undefined) this.watch(next); // the worker starts it now: its time counts from here
      this.dispatch();
      done?.(e.data);
    };
    w.onerror = () => {
      for (const x of this.pool ?? []) x.terminate();
      this.pool = []; this.held.clear();
      const stuck = [...this.pending.values()]; this.pending.clear();
      for (const q of this.queue) { const f = this.waiting.get(q.id); if (f) stuck.push(f); this.waiting.delete(q.id); }
      this.queue = [];
      for (const f of stuck) f({ id: -1, ms: 0, error: 'worker failed' });
    };
    return w;
  }
  /** The callbacks of the queued jobs (they are moved to `pending` when a worker takes them). */
  private waiting = new Map<number, (r: PrintReply) => void>();

  /** Give queued jobs to the workers that hold fewer than `PER_WORKER`, the least loaded first. */
  private dispatch(): void {
    for (const pool = this.pool ?? []; this.queue.length;) {
      let best: Worker | undefined;
      for (const w of pool) {
        const held = this.held.get(w), n = !held || [...held].some((id) => this.long.has(id)) ? PER_WORKER : held.size;
        if (n < PER_WORKER && (!best || n < this.held.get(best)!.size)) best = w;
      }
      if (!best) return;
      const full = this.sharing.size >= Math.max(1, pool.length - 1);
      const at = this.queue.findIndex((q) => !q.share || !full);
      if (at < 0) return;
      const [req] = this.queue.splice(at, 1) as [PrintRequest];
      const done = this.waiting.get(req.id)!; this.waiting.delete(req.id);
      this.pending.set(req.id, done); this.held.get(best)!.add(req.id);
      if (weight(req.job) === 2) this.long.add(req.id);
      if (req.share) this.sharing.add(req.id);
      if (this.held.get(best)!.size === 1) this.watch(req.id); // one behind another is not started yet
      best.postMessage(req);
    }
  }

  /** Give up on a job its worker has had for `PRINT_LIMIT_MS`: the worker is taken for dead. */
  private watch(id: number): void {
    let seen = 0;
    const timer = setInterval(() => {
      const done = this.pending.get(id);
      if (done && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) seen += TICK_MS;
      if (done && seen < PRINT_LIMIT_MS) return;
      clearInterval(timer);
      if (done) this.replace(id, seen);
    }, TICK_MS);
  }

  /** End the worker that holds `id`, answer all it held with a failure, and start another for the jobs that wait. */
  private replace(id: number, ms: number): void {
    const dead = this.pool?.find((w) => this.held.get(w)?.has(id));
    if (!dead) return;
    const lost = [...this.held.get(dead)!];
    dead.terminate();
    this.held.delete(dead);
    this.pool = this.pool!.filter((w) => w !== dead);
    try { this.pool.push(this.spawn()); } catch { /* one worker fewer */ }
    for (const job of lost) {
      const done = this.pending.get(job);
      this.pending.delete(job); this.long.delete(job); this.sharing.delete(job);
      done?.({ id: job, ms, error: 'no answer from the worker' });
    }
    if (!this.pool.length) { // nobody left to take them
      for (const q of this.queue) { this.waiting.get(q.id)?.({ id: q.id, ms: 0, error: 'no print worker' }); this.waiting.delete(q.id); }
      this.queue = [];
    }
    this.dispatch();
  }

  /** Whether prints can be made off the main thread at all here. */
  get available(): boolean { return this.enabled && this.workers().length > 0; }

  /**
   * The record of a build's prints, drawn in a worker. One caller consumes it (the pictures are released once replayed);
   * asking again for a build that is still in flight returns the same record, so ask once per build.
   * `always` uses the worker even while `enabled` is off: for a build that would stop the page for seconds on this thread.
   * `shared` draws its prints on several workers at once, all but one of them: for a long job the player waits for. Not in WebKit (every
   * browser on an iPhone): the memory was higher there at the end of the loading screen, and iOS stops a page that takes too much.
   */
  prepare(job: PrintJob, always = false, shared = false): Promise<PrintRecord[] | undefined> {
    const pool = always || this.enabled ? this.workers() : [];
    if (!pool.length) return Promise.resolve(undefined);
    const key = jobKey(job);
    const have = this.inflight.get(key);
    if (have) return have;
    const of = shared && !readbackIsSlow() ? Math.min(MAX_SHARES, pool.length - 1) : 1;
    const p = (of > 1 ? this.askShares(job, of) : this.ask(job)).then(async (records) => {
      this.inflight.delete(key);
      // a warm-up that fails (no canvas memory left) must still answer: the caller then builds on its own, or fails alone
      try { if (records) await this.warm(records); return records; } catch (e) { releasePrints(records!); console.warn(`prints: ${e instanceof Error ? e.message : String(e)}`); return undefined; }
    });
    this.inflight.set(key, p);
    return p;
  }

  /** The records of a job, or of a share of it, from one worker; undefined when it failed (it is said in the console). */
  private ask(job: PrintJob, share?: Share): Promise<PrintRecord[] | undefined> {
    if (!this.pool?.length) return Promise.resolve(undefined);
    const id = this.next++;
    return new Promise((resolve) => {
      this.waiting.set(id, (r) => {
        if (r.records) {
          this.totals.jobs++; this.totals.workerMs += r.ms; if (r.cached) this.totals.cached++;
          for (const x of r.records) this.totals.megapixels += ((x.image?.width ?? 0) * (x.image?.height ?? 0) + (x.glow?.width ?? 0) * (x.glow?.height ?? 0)) / 1e6;
          const now = performance.now(), k = (this.totals.byKind[job.kind] ??= { n: 0, ms: 0, first: now, last: now });
          k.n++; k.ms += r.ms; k.last = now;
        } else { this.totals.failed++; console.warn(`prints: ${r.error ?? 'failed'}`); }
        resolve(r.records);
      });
      // the player's figure and the buildings first, then the longest jobs ahead of the short ones that wait (the last job to finish decides when the start is in), the rest in the order they were asked for
      const at = this.queue.findIndex((q) => weight(q.job) < weight(job));
      this.queue.splice(at < 0 ? this.queue.length : at, 0, { id, job, keep: this.keep, ...(share && { share }) });
      this.dispatch();
    });
  }

  /** The records of a job drawn in `of` shares, in the order of the build. A share that fails is asked for one more time; without it the job has failed. */
  private async askShares(job: PrintJob, of: number): Promise<PrintRecord[] | undefined> {
    const shares = await Promise.all(Array.from({ length: of }, async (_, part) => (await this.ask(job, { part, of })) ?? this.ask(job, { part, of })));
    const records = shares.flatMap((r) => r ?? []);
    if (shares.every((r) => r)) return records.sort((a, b) => a.at! - b.at!);
    releasePrints(records);
    return undefined;
  }

  /** The pictures of a record put on canvases a few at a time, a frame apart: the build that replays them then only assembles. */
  private async warm(records: PrintRecord[]): Promise<void> {
    let t0 = performance.now();
    const paced = paceByFrame(PREPAINT_SLICE_MS);
    for (const r of records) {
      prepaint(r);
      if (!behindTheScreen.on) await paced();
      else if (performance.now() - t0 > PREPAINT_SLICE_BEHIND_MS) { await nextTask(); t0 = performance.now(); }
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
