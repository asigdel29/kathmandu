/**
 * How far the start has come, for the loading screen's bar: bytes of the start set (the game's code, the tiles the first view shows, the
 * range, the heroes, the sound) and then the steps that follow the last byte (the paper built, the shaders linked, the world settled).
 * The bar only ever moves forward.
 */

/** What the bytes are worth of the whole: the network is most of the wait, the steps after it the rest. */
export const BYTES_SHARE = 0.85;

/** About what a tile's files weigh on the wire, by detail (KB): the bar's guess until the tile is in (the bucket's average over the valley's core). */
export const TILE_KB = { 0: 700, 1: 130, 2: 26 } as const;

/** Which part of the start a file belongs to; undefined for what the start does not count. */
export function partOf(url: string): string | undefined {
  let path: string;
  try { path = new URL(url, 'http://x/').pathname; } catch { return undefined; }
  const tile = /\/tiles\/(x\d+_y\d+)\//.exec(path);
  if (tile) return `tile:${tile[1]}`;
  if (/\/heroes\//.test(path)) return 'heroes';
  if (/\/assets\/[^/]+\.js$/.test(path)) return 'js';
  if (/\/audio\//.test(path)) return 'audio';
  if (/range\.bin|peaks\.json/.test(path)) return 'range';
  return undefined;
}

interface Part { expect: number; got: number; done: boolean }

export class LoadProgress {
  private parts = new Map<string, Part>();
  private steps = { done: 0, of: 1 };
  private high = 0;

  /** A part of the start and what it should weigh (bytes). Asking again for a known part changes nothing. */
  expect(key: string, bytes: number): void {
    if (!this.parts.has(key) && bytes > 0) this.parts.set(key, { expect: bytes, got: 0, done: false });
  }

  /** Bytes of a part that have come in so far (it counts for no more than it was expected to weigh, and never all of it before it is done). */
  got(key: string, bytes: number): void {
    const p = this.parts.get(key);
    if (p) p.got = Math.max(p.got, bytes);
  }

  /** A part is in: all of its expected weight counts. */
  finish(key: string): void {
    const p = this.parts.get(key);
    if (p) { p.done = true; p.got = p.expect; }
  }

  /** The steps after the bytes: `done` of `of`. */
  step(done: number, of: number): void { this.steps = { done: Math.min(done, of), of: Math.max(1, of) }; }

  /** The share of the start set's bytes that is in, 0..1. */
  get bytes(): number {
    let total = 0, have = 0;
    for (const p of this.parts.values()) { total += p.expect; have += p.done ? p.expect : Math.min(p.got, p.expect * 0.95); }
    return total > 0 ? have / total : 0;
  }

  /** The bar, 0..1: never back, and not 1 until `complete`. */
  get fraction(): number {
    const f = BYTES_SHARE * this.bytes + (1 - BYTES_SHARE) * (this.steps.done / this.steps.of);
    this.high = Math.max(this.high, Math.min(0.99, f));
    return this.high;
  }

  /** Everything is in: the bar is full. */
  complete(): number { this.high = 1; return 1; }
}
