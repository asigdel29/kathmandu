import { describe, expect, it } from 'vitest';
import { COVER_KEYS, coverTextures, coverWeights, LANDCOVER_TINTS, sampleCover } from './cover.ts';

const N = 65, CELL = 12.5, TILE = 800;

/** A world made of the six covers in wavy bands, as a function of the world position: what the pipeline's polygons give both tiles. */
const coverAt = (x: number, z: number) => COVER_KEYS[Math.abs(Math.floor((x + 0.3 * z + 40 * Math.sin(z / 150)) / 170)) % COVER_KEYS.length]!;
const tintsOf = (ox: number, oz: number) => {
  const t = new Float32Array(N * N * 3);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) t.set(LANDCOVER_TINTS[coverAt(ox + c * CELL, oz + r * CELL)], (r * N + c) * 3);
  return t;
};

describe('page land cover', () => {
  it('weights each tint to its own cover, summing to 1', () => {
    for (const [i, k] of COVER_KEYS.entries()) {
      const w = coverWeights(...LANDCOVER_TINTS[k]);
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      expect(w[i]).toBeGreaterThan(0.95);
    }
  });

  it('keeps farmland and the other covers in their own channels (none overwritten)', () => {
    const t = coverTextures(Float32Array.from(LANDCOVER_TINTS.farmland), 1);
    expect([...t.t0.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    const g = coverTextures(Float32Array.from(LANDCOVER_TINTS.grass), 1);
    expect([g.t0[3], g.t1[0], g.t1[1]]).toEqual([0, 255, 0]);
  });

  it('prints adjacent tiles alike along their shared edge, within 1/255', () => {
    const A = coverTextures(tintsOf(0, 0), N), B = coverTextures(tintsOf(TILE, 0), N);
    let worst = 0, checked = 0;
    for (let z = 0; z <= TILE; z += 7.3) {
      const a = sampleCover(A, TILE, TILE, z), b = sampleCover(B, TILE, 0, z);
      for (let k = 0; k < 6; k++) worst = Math.max(worst, Math.abs(a[k]! - b[k]!));
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
    expect(worst).toBeLessThanOrEqual(1);
    // and the shared column of bytes is identical
    for (let r = 0; r < N; r++) for (let k = 0; k < 4; k++) {
      expect(A.t0[(r * N + N - 1) * 4 + k]).toBe(B.t0[(r * N) * 4 + k]);
      if (k < 2) expect(A.t1[(r * N + N - 1) * 4 + k]).toBe(B.t1[(r * N) * 4 + k]);
    }
    // the world does change across the border somewhere along it, so the test is not vacuous
    const covers = new Set<string>(); for (let z = 0; z <= TILE; z += 12.5) covers.add(coverAt(TILE, z));
    expect(covers.size).toBeGreaterThan(1);
  });

  it('also meets along the shared edge of tiles stacked north-south', () => {
    const A = coverTextures(tintsOf(0, 0), N), B = coverTextures(tintsOf(0, TILE), N);
    for (let x = 0; x <= TILE; x += 9.1) {
      const a = sampleCover(A, TILE, x, TILE), b = sampleCover(B, TILE, x, 0);
      for (let k = 0; k < 6; k++) expect(Math.abs(a[k]! - b[k]!)).toBeLessThanOrEqual(1);
    }
  });
});

it('works the cover textures out a few rows at a time, to the same bytes', async () => {
  const { coverTexturesSliced, coverTextures } = await import('./cover.ts');
  const n = 33, tints = new Float32Array(n * n * 3);
  for (let i = 0; i < tints.length; i++) tints[i] = ((i * 2654435761) >>> 0) / 4294967296;
  let slices = 0;
  const got = await coverTexturesSliced(tints, n, async () => { slices++; });
  const want = coverTextures(tints, n);
  expect([...got.t0]).toEqual([...want.t0]);
  expect([...got.t1]).toEqual([...want.t1]);
  expect(slices).toBeGreaterThan(3); // handed the frame back along the way
});
