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
  /** Main-thread ms of each drawn frame; time = when its callback began. */
  readonly frame = new Ring();
  readonly key = new Ring();
  readonly drag = new Ring();
  readonly wheel = new Ring();

  /** Record an input: `e.timeStamp` to now, in the handler that has just written the state. */
  input(kind: InputKind, eventStamp: number): void {
    const now = performance.now();
    this[kind].push(now, now - eventStamp);
  }

  snapshot(): Record<'frame' | InputKind, { t: number[]; v: number[] }> {
    return { frame: this.frame.read(), key: this.key.read(), drag: this.drag.read(), wheel: this.wheel.read() };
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
