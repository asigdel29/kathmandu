/**
 * Land cover of the printed page. The pipeline writes one tint per terrain vertex (terrain.glb COLOR_0, one of six
 * covers); the page keeps them as two small RGBA8 weight textures (one texel per vertex), which the page shader samples
 * bilinearly, warps with world-space noise and sharpens into torn region borders. Vertices on a tile border are shared
 * by both tiles, so the weights along a shared edge are identical bytes, and everything else in the print is a function
 * of the world position: tile prints meet without a seam.
 */
/** Land-cover tints the pipeline writes to terrain.glb COLOR_0 (linear), mirrored from its LANDCOVER table. */
export const LANDCOVER_TINTS: Record<'urban' | 'park' | 'forest' | 'farmland' | 'grass' | 'scrub', [number, number, number]> = {
  urban: [0.52, 0.48, 0.42], park: [0.30, 0.45, 0.22], forest: [0.16, 0.30, 0.14],
  farmland: [0.55, 0.47, 0.25], grass: [0.36, 0.50, 0.26], scrub: [0.33, 0.40, 0.22],
};

export const COVER_KEYS = ['urban', 'park', 'forest', 'farmland', 'grass', 'scrub'] as const;
export type CoverKey = (typeof COVER_KEYS)[number];
export const COVER_COUNT = COVER_KEYS.length;

const SIGMA = 0.02;

/** The six cover weights (sum 1) of a vertex tint; an unknown tint is urban. */
export function coverWeights(r: number, g: number, b: number): number[] {
  const w = COVER_KEYS.map((k) => { const t = LANDCOVER_TINTS[k]; return Math.exp(-((t[0] - r) ** 2 + (t[1] - g) ** 2 + (t[2] - b) ** 2) / (2 * SIGMA * SIGMA)); });
  const s = w.reduce((a, b2) => a + b2, 0);
  if (s < 1e-6) return COVER_KEYS.map((k) => (k === 'urban' ? 1 : 0));
  return w.map((v) => v / s);
}

export interface CoverTextures { size: number; t0: Uint8Array; t1: Uint8Array }

/** Two RGBA8 textures (urban, park, forest, farmland | grass, scrub) from n x n vertex tints (rgb triplets, row-major). */
export function coverTextures(tints: ArrayLike<number>, n: number): CoverTextures {
  const t0 = new Uint8Array(n * n * 4), t1 = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const w = coverWeights(tints[i * 3]!, tints[i * 3 + 1]!, tints[i * 3 + 2]!);
    for (let k = 0; k < 4; k++) t0[i * 4 + k] = Math.round(w[k]! * 255);
    t1[i * 4] = Math.round(w[4]! * 255); t1[i * 4 + 1] = Math.round(w[5]! * 255); t1[i * 4 + 3] = 255;
  }
  return { size: n, t0, t1 };
}

/** `coverTextures`, a row at a time, calling `slice` between rows (which may hand the frame back). */
export async function coverTexturesSliced(tints: ArrayLike<number>, n: number, slice: () => Promise<void>): Promise<CoverTextures> {
  const t0 = new Uint8Array(n * n * 4), t1 = new Uint8Array(n * n * 4);
  for (let r = 0; r < n; r++) {
    if (!(r & 7)) await slice();
    for (let i = r * n; i < (r + 1) * n; i++) {
      const w = coverWeights(tints[i * 3]!, tints[i * 3 + 1]!, tints[i * 3 + 2]!);
      for (let k = 0; k < 4; k++) t0[i * 4 + k] = Math.round(w[k]! * 255);
      t1[i * 4] = Math.round(w[4]! * 255); t1[i * 4 + 1] = Math.round(w[5]! * 255); t1[i * 4 + 3] = 255;
    }
  }
  return { size: n, t0, t1 };
}

/** The weights texture sampled bilinearly at tile-local (x, z) metres: what the shader reads (8-bit, 0..255 per cover). */
export function sampleCover(tex: CoverTextures, tileM: number, x: number, z: number): number[] {
  const n = tex.size, M = n - 1;
  const fx = Math.min(Math.max((x / tileM) * M, 0), M), fz = Math.min(Math.max((z / tileM) * M, 0), M);
  const c = Math.min(Math.floor(fx), M - 1), r = Math.min(Math.floor(fz), M - 1), tx = fx - c, tz = fz - r;
  const at = (rr: number, cc: number, t: Uint8Array, k: number) => t[(rr * n + cc) * 4 + k]!;
  const lerp = (t: Uint8Array, k: number) => (at(r, c, t, k) * (1 - tx) + at(r, c + 1, t, k) * tx) * (1 - tz) + (at(r + 1, c, t, k) * (1 - tx) + at(r + 1, c + 1, t, k) * tx) * tz;
  return [lerp(tex.t0, 0), lerp(tex.t0, 1), lerp(tex.t0, 2), lerp(tex.t0, 3), lerp(tex.t1, 0), lerp(tex.t1, 1)];
}
