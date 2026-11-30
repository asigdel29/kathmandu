import { hash01 } from '@ktm/geo';

/** A small seeded generator (mulberry32): the same seed gives the same run, so activities replay in tests and captures. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed from any mix of strings and numbers (a route id and a stop index, a place id and a counter). */
export function seedOf(...parts: (string | number)[]): number {
  return Math.floor(hash01(parts.join('|')) * 4294967296) >>> 0;
}

/** Index of a seeded pick from a list; undefined when the list is empty. */
export function pick<T>(list: readonly T[], r: () => number): T | undefined {
  return list.length === 0 ? undefined : list[Math.min(list.length - 1, Math.floor(r() * list.length))];
}
