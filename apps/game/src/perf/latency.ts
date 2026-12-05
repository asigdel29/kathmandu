/**
 * What the player's input and each frame cost the main thread, kept in fixed buffers so the recording itself allocates
 * nothing: a frame is timed from the start of the animation callback to its end, an input from the time the browser
 * stamped the event to the end of the handler that wrote its state. `bun run perf` reads the buffers back.
 */
export type InputKind = 'key' | 'drag' | 'wheel';

const SIZE = 8192;

/** A ring of (time, value) pairs: the newest SIZE records, with no allocation after construction. */
export class Ring {
  private readonly t = new Float64Array(SIZE);
  private readonly v = new Float64Array(SIZE);
  private n = 0;
  push(t: number, v: number): void { const i = this.n % SIZE; this.t[i] = t; this.v[i] = v; this.n++; }
  get count(): number { return Math.min(this.n, SIZE); }
  /** Oldest first. */
  read(): { t: number[]; v: number[] } {
    const c = this.count, from = this.n - c, t: number[] = [], v: number[] = [];
    for (let k = 0; k < c; k++) { const i = (from + k) % SIZE; t.push(this.t[i]!); v.push(this.v[i]!); }
    return { t, v };
  }
  clear(): void { this.n = 0; }
}

export class Latency {
  private readonly lapNames: string[] = [];
  private readonly lapIndex = new Map<string, number>();
  private lapAcc = new Float64Array(64);
  private lapAt = 0;

  /** Start timing the parts of an update. */
  lapStart(): void { this.lapAt = performance.now(); }
  /** The time since the last lap or the start belongs to the part called `name` (parts are made on first use, in the order they first run). */
  lap(name: string): void {
    const now = performance.now();
    let i = this.lapIndex.get(name);
    if (i === undefined) {
      i = this.lapNames.length; this.lapNames.push(name); this.lapIndex.set(name, i);
      if (i >= this.lapAcc.length) { const bigger = new Float64Array(this.lapAcc.length * 2); bigger.set(this.lapAcc); this.lapAcc = bigger; }
    }
    this.lapAcc[i]! += now - this.lapAt; this.lapAt = now;
  }
  /** Milliseconds spent in each part since the page began. */
  sectionTotals(): { names: string[]; ms: number[] } { return { names: [...this.lapNames], ms: Array.from(this.lapAcc.subarray(0, this.lapNames.length)) }; }

  /** Main-thread ms of each drawn frame; time = when its callback began. */
  readonly frame = new Ring();
  readonly key = new Ring();
  readonly drag = new Ring();
  readonly wheel = new Ring();
  /** The same inputs, timed from the start of the handler to its end: the part of the wait that the handler's own work is. */
  readonly keyRun = new Ring();
  readonly dragRun = new Ring();
  readonly wheelRun = new Ring();
  /** Animation callbacks that ran, draw submissions made in them, and the most any one callback made (one submission per callback means nothing queues a second frame). */
  callbacks = 0;
  submits = 0;
  maxSubmits = 0;
  private submitsBefore = 0;
  /** An animation callback begins. */
  callbackStart(): void { this.callbacks++; this.submitsBefore = this.submits; }
  /** The callback ends: how many frames it submitted. */
  callbackEnd(): void { const n = this.submits - this.submitsBefore; if (n > this.maxSubmits) this.maxSubmits = n; }

  /**
   * Record an input that a handler has just written the state for: the browser's stamp on the event to now (queueing
   * behind other work, then the handler), and `start` (the handler's first line) to now (the handler alone).
   */
  input(kind: InputKind, eventStamp: number, start: number): void {
    const now = performance.now();
    this[kind].push(now, now - eventStamp);
    this[`${kind}Run`].push(now, now - start);
  }

  snapshot(): Record<'frame' | InputKind | `${InputKind}Run`, { t: number[]; v: number[] }> {
    return { frame: this.frame.read(), key: this.key.read(), drag: this.drag.read(), wheel: this.wheel.read(), keyRun: this.keyRun.read(), dragRun: this.dragRun.read(), wheelRun: this.wheelRun.read() };
  }
}

/** One recorder for the page: the handlers and the frame loop share it. */
export const latency = new Latency();

/** The p-th percentile (0-100) of values, nearest rank; 0 for none. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
}
