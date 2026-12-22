/**
 * Seeded property tests: a check run over many inputs drawn from `rng` (`activities/rng.ts`), so a failure repeats.
 *
 * Each case draws its input from its own generator, seeded with `seedOf(seed, case)`. A failure throws one error that
 * names the seed, the case and the input. Run the same test with `PROPERTY_SEED=<seed>` to repeat the run. A run returns
 * its case count, so a test can assert that the check ran at all.
 */
import { rng, seedOf } from '../activities/rng.ts';

export type Rand = () => number;
export interface PropertyOptions { seed: number; cases?: number }
export interface PropertyRun { seed: number; cases: number }

export const DEFAULT_CASES = 1000;

/** The seed of a run: `PROPERTY_SEED` from the environment when it is set, else the test's own seed. */
export function runSeed(seed: number): number {
  const env = typeof process === 'undefined' ? undefined : process.env.PROPERTY_SEED;
  const n = env === undefined || env === '' ? NaN : Number(env);
  return Number.isInteger(n) ? n >>> 0 : seed >>> 0;
}

/** A short, printable form of an input (bytes as hex, long text cut). */
export function show(v: unknown): string {
  let s: string;
  if (v instanceof Uint8Array) s = `bytes(${v.length}) ${Array.from(v.subarray(0, 32), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  else if (typeof v === 'string') s = JSON.stringify(v);
  else { try { s = JSON.stringify(v) ?? String(v); } catch { s = String(v); } }
  return s.length > 300 ? `${s.slice(0, 300)}...` : s;
}

function failure(seed: number, i: number, input: unknown, e: unknown): Error {
  const why = e instanceof Error ? e.message : String(e);
  return new Error(`property failed: seed ${seed}, case ${i}, input ${show(input)}: ${why}\nrepeat with PROPERTY_SEED=${seed}`, { cause: e });
}

/** Runs `check` on `cases` inputs from `gen`. Throws on the first failure, with the seed in the message. */
export function forAll<T>(opts: PropertyOptions, gen: (r: Rand) => T, check: (v: T) => void): PropertyRun {
  const seed = runSeed(opts.seed);
  const cases = opts.cases ?? DEFAULT_CASES;
  for (let i = 0; i < cases; i++) {
    const input = gen(rng(seedOf(seed, i)));
    try { check(input); } catch (e) { throw failure(seed, i, input, e); }
  }
  return { seed, cases };
}

/** `forAll` for a check that returns a promise. */
export async function forAllAsync<T>(opts: PropertyOptions, gen: (r: Rand) => T, check: (v: T) => Promise<void>): Promise<PropertyRun> {
  const seed = runSeed(opts.seed);
  const cases = opts.cases ?? DEFAULT_CASES;
  for (let i = 0; i < cases; i++) {
    const input = gen(rng(seedOf(seed, i)));
    try { await check(input); } catch (e) { throw failure(seed, i, input, e); }
  }
  return { seed, cases };
}

// Generators.

export const int = (r: Rand, lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
export const oneOf = <T>(r: Rand, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(r() * list.length))]!;
export const bool = (r: Rand): boolean => r() < 0.5;

/** A finite number: small and large, whole and fractional, negative and positive (never -0, which JSON writes as 0). */
export function finite(r: Rand): number {
  const k = int(r, 0, 5);
  const v = k === 0 ? int(r, -10, 10)
    : k === 1 ? (r() - 0.5) * 2e4
    : k === 2 ? (r() - 0.5) * 2e13
    : k === 3 ? oneOf(r, [Number.MAX_VALUE, -Number.MAX_VALUE, Number.MIN_VALUE, Number.EPSILON, 1e308, -1e-308])
    : k === 4 ? r()
    : int(r, 0, 2 ** 31);
  return v + 0;
}

const CHARS = ['a', 'z', 'A', '0', '9', ' ', '"', '\\', '/', '{', '}', '[', ']', ',', ':', '\n', '\t', '\u0000', '\u00e9', '\u0915', '\u2028', '\ud83d\ude00', '\ud800'];
export function text(r: Rand, max = 12): string {
  let s = '';
  for (let n = int(r, 0, max); n > 0; n--) s += oneOf(r, CHARS);
  return s;
}

/** A random JSON value, up to `depth` levels of arrays and objects. Object keys come from `keys` half of the time. */
export function jsonValue(r: Rand, depth = 3, keys: readonly string[] = []): unknown {
  const k = int(r, 0, depth > 0 ? 7 : 4);
  switch (k) {
    case 0: return null;
    case 1: return bool(r);
    case 2: return finite(r);
    case 3: return text(r);
    case 4: return oneOf(r, ['', '1', 'true', 'null', 'taxi', 'NaN']);
    case 5: case 6: {
      const o: Record<string, unknown> = {};
      for (let n = int(r, 0, 6); n > 0; n--) o[keys.length && bool(r) ? oneOf(r, keys) : text(r, 6)] = jsonValue(r, depth - 1, keys);
      return o;
    }
    default: return Array.from({ length: int(r, 0, 5) }, () => jsonValue(r, depth - 1, keys));
  }
}

/** JSON text that `JSON.parse` reads but `JSON.stringify` never writes: numbers that overflow to infinity, odd spellings. */
export const ODD_NUMBERS = ['1e999', '-1e999', '1E400', '-0', '0.0', '1e-400', '123456789012345678901234567890', '2e308'] as const;

/** Raw JSON text for one value: a random value written by `JSON.stringify`, or one of `ODD_NUMBERS`. */
export function jsonText(r: Rand, depth = 2, keys: readonly string[] = []): string {
  return r() < 0.25 ? oneOf(r, ODD_NUMBERS) : JSON.stringify(jsonValue(r, depth, keys));
}

export function bytes(r: Rand, max: number): Uint8Array {
  return fillBytes(r, new Uint8Array(int(r, 0, max)));
}

/** Fills `out` with random bytes, four from each draw (a height file is 16,900 bytes, and a case must stay cheap). */
export function fillBytes(r: Rand, out: Uint8Array): Uint8Array {
  for (let i = 0; i < out.length; i += 4) {
    let v = Math.floor(r() * 4294967296);
    for (let j = i; j < i + 4 && j < out.length; j++) { out[j] = v & 255; v >>>= 8; }
  }
  return out;
}
