import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BASE_ELEVATION_M, HEIGHT_STEP, HEIGHTMAP_N, lonLatToLocal, tileId, tileOrigin } from '@ktm/geo';
import type { ManifestHero } from '@ktm/schema';
import { cutUnderWater, dryWaterModel, heroWaterAt, heroWaters, levelBoatWater, tileWater, waterFlat, WATER_BED_M, WATER_FLAT_MARGIN_M, WATER_SHORE_DEPTH_MAX_M } from './heroWater.ts';

const N = HEIGHTMAP_N;
// a hero in the middle of a tile, a 100 x 60 m lake about its anchor
const id = tileId(11, 9), o = tileOrigin(id);
const at = { x: o.x + 400, z: o.z + 400 };
const lonLat = (x: number, z: number) => {
  // invert lonLatToLocal numerically (it is linear)
  const a = lonLatToLocal(85, 27.6), b = lonLatToLocal(86, 28.6);
  return { lon: 85 + (x - a.x) / (b.x - a.x), lat: 27.6 + (z - a.z) / (b.z - a.z) };
};
const LAKE: [number, number][] = [[-46, -31], [46, -31], [46, 31], [-46, 31]];
const hero = (paper: Record<string, unknown> | undefined, rotationDeg = 0, footprint = LAKE): ManifestHero =>
  ({ tile: id, ...lonLat(at.x, at.z), rotationDeg, scale: 1, legacy: false, paper, footprint } as unknown as ManifestHero);
const recipe = (water?: Record<string, unknown>) => ({ version: 1, kit: 'ensemble', seed: 1, site: { kind: 'none', ...(water ? { water } : {}) }, params: { parts: [] } });
const slope = () => { const h = new Float32Array(N * N); for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) h[r * N + c] = 1390 + (c - 32) * 2; return h; };
const vertex = (h: Float32Array, wx: number, wz: number) => h[Math.round((wz - o.z) / HEIGHT_STEP) * N + Math.round((wx - o.x) / HEIGHT_STEP)]!;

describe('heroWaters', () => {
  it('finds none in a manifest of heroes without water, or of model heroes', () => {
    expect(heroWaters({ a: hero(recipe()), b: hero(undefined), c: hero({ version: 1, kit: 'stupa', seed: 1, params: {} }) })).toEqual([]);
  });
  it('takes the footprint as the outline when the water names none, in world metres', () => {
    const [w, ...rest] = heroWaters({ lake: hero(recipe({ elevation: 1391 })) });
    expect(rest).toHaveLength(0);
    expect(w!.slug).toBe('lake');
    expect(w!.elevation).toBe(1391);
    w!.ring.forEach(([x, z], i) => { expect(x).toBeCloseTo(at.x + LAKE[i]![0], 3); expect(z).toBeCloseTo(at.z + LAKE[i]![1], 3); });
  });
  it('turns its own outline with the hero frame, as the page under the hero is turned', () => {
    const ring: [number, number][] = [[0, 0], [20, 0], [20, 10]];
    const h = hero(recipe({ elevation: 1391, ring }), 30);
    const w = heroWaters({ lake: h })[0]!, a = lonLatToLocal(h.lon, h.lat), t = -30 * Math.PI / 180;
    // as frameHeightAt turns the hero frame: (a.x + x cos t + z sin t, a.z - x sin t + z cos t)
    const f = (x: number, z: number) => [a.x + x * Math.cos(t) + z * Math.sin(t), a.z - x * Math.sin(t) + z * Math.cos(t)] as const;
    w.ring.forEach(([x, z], i) => { const p = f(ring[i]![0], ring[i]![1]); expect(x).toBeCloseTo(p[0], 6); expect(z).toBeCloseTo(p[1], 6); });
    expect(Math.hypot(w.ring[1]![0] - w.ring[0]![0], w.ring[1]![1] - w.ring[0]![1])).toBeCloseTo(20, 6);
  });
});

describe('cutUnderWater', () => {
  const waters = heroWaters({ lake: hero(recipe({ elevation: 1391 })) });
  const inLake = (x: number, z: number) => Math.abs(x) < 46 && Math.abs(z) < 31;
  it('cuts the ground inside the outline to under the water, just under it away from the shore, and leaves the rest', () => {
    const h = slope(), cut = cutUnderWater(id, h, waters);
    expect(cut).not.toBe(h);
    let inside = 0, open = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const x = c * HEIGHT_STEP - 400, z = r * HEIGHT_STEP - 400, k = r * N + c;
      if (!inLake(x, z)) { expect(cut[k]).toBe(h[k]); continue; }
      inside++;
      expect(cut[k]).toBeLessThanOrEqual(Math.min(h[k]!, 1391 - WATER_BED_M) + 1e-3);
      // a vertex with water all round it lies just under the water (or lower, as it was)
      if (inLake(x + HEIGHT_STEP, z + HEIGHT_STEP) && inLake(x - HEIGHT_STEP, z - HEIGHT_STEP)) { open++; expect(cut[k]).toBeCloseTo(Math.min(h[k]!, 1391 - WATER_BED_M), 4); }
    }
    expect(inside).toBeGreaterThan(20);
    expect(open).toBeGreaterThan(5);
    // ground that is already under the bed (the deep end) is never raised
    expect(vertex(cut, at.x - 25, at.z)).toBe(vertex(h, at.x - 25, at.z));
    expect(vertex(cut, at.x + 25, at.z)).toBeCloseTo(1391 - WATER_BED_M, 4);
  });
  it('puts the shore on the outline: the cut ground meets the water level within a metre of it, not a grid cell inside', () => {
    const bank = new Float32Array(N * N).fill(1400), cut = cutUnderWater(id, bank, waters);
    // where the ground between two samples crosses the water (1391), linearly, from the inside sample out
    const crossing = (a: number, b: number) => (1391 - a) / (b - a) * HEIGHT_STEP;
    // along the row through the anchor: samples at x = 37.5 (in) and 50 (out); the outline is at 46
    expect(37.5 + crossing(vertex(cut, at.x + 37.5, at.z), vertex(cut, at.x + 50, at.z))).toBeCloseTo(46, 0);
    // along the column: z = 25 (in) and 37.5 (out); the outline is at 31
    expect(25 + crossing(vertex(cut, at.x, at.z + 25), vertex(cut, at.x, at.z + 37.5))).toBeCloseTo(31, 0);
    expect(Math.min(...cut)).toBeGreaterThanOrEqual(1391 - WATER_SHORE_DEPTH_MAX_M - 1e-3);
  });
  it('gives back the same heights where no water reaches the tile', () => {
    const h = slope();
    expect(cutUnderWater(tileId(30, 20), h, waters)).toBe(h);
    expect(cutUnderWater(id, h, [])).toBe(h);
  });
  it('cuts the border both neighbours share the same way, so the seam stays closed', () => {
    // a lake across the border between two tiles
    const edge = { x: o.x + 800, z: o.z + 400 }, ring: [[number, number], [number, number], [number, number], [number, number]] = [[-40, -30], [40, -30], [40, 30], [-40, 30]];
    const w = heroWaters({ lake: { ...hero(recipe({ elevation: 1391, ring })), ...lonLat(edge.x, edge.z) } as ManifestHero });
    const flat = () => new Float32Array(N * N).fill(1400);
    const left = cutUnderWater(id, flat(), w), right = cutUnderWater(tileId(12, 9), flat(), w);
    for (let r = 0; r < N; r++) expect(left[r * N + N - 1]).toBe(right[r * N]);
    expect(left[32 * N + N - 1]).toBeCloseTo(1391 - WATER_BED_M, 4);
  });
});

describe('the tile\'s own water print', () => {
  it('is left out of the water model on the hero water, and kept elsewhere', () => {
    const waters = heroWaters({ lake: hero(recipe({ elevation: 1391 })) });
    // two triangles in the tile frame: one on the lake (about the anchor, tile-local 400, 400), one far off
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([398, -20, 398, 402, -20, 398, 398, -20, 402, 100, -20, 100, 104, -20, 100, 100, -20, 104], 3));
    const root = new THREE.Group(); root.add(new THREE.Mesh(g));
    dryWaterModel(id, root, waters);
    expect(Array.from(g.getIndex()!.array)).toEqual([3, 4, 5]);
    const far = new THREE.BufferGeometry(); far.setAttribute('position', g.getAttribute('position'));
    const other = new THREE.Group(); other.add(new THREE.Mesh(far));
    dryWaterModel(tileId(30, 20), other, waters);
    expect(far.getIndex()).toBeNull();
  });
  it('gathers the cut, the flat decree, the dry model and the boats for the tile loader', () => {
    const tw = tileWater({ lake: hero(recipe({ elevation: 1391 })) });
    expect(tw.cut(id, slope())[32 * N + 34]).toBeCloseTo(1391 - WATER_BED_M, 4);
    expect(tw.flat(at.x, at.z)).toBe(true);
    expect(tw.flat(at.x + 200, at.z)).toBe(false);
  });
});

describe('heroWaterAt and the boats\' water', () => {
  const waters = heroWaters({ lake: hero(recipe({ elevation: 1391 })) });
  it('finds the water a world point is on', () => {
    expect(heroWaterAt(waters, at.x + 10, at.z - 5)?.slug).toBe('lake');
    expect(heroWaterAt(waters, at.x + 60, at.z)).toBeUndefined();
  });
  it('sets the tile\'s water triangles on the hero water to its surface, and leaves the rest and a dry manifest alone', () => {
    // world triangles (x, y, z) x 3: one on the lake, one far off
    const tris = Float32Array.from([at.x, -20, at.z, at.x + 4, -20, at.z, at.x, -20, at.z + 4, at.x + 300, -20, at.z, at.x + 304, -20, at.z, at.x + 300, -20, at.z + 4]);
    const out = levelBoatWater(tris, waters);
    expect([out[1], out[4], out[7]]).toEqual([1391 - BASE_ELEVATION_M, 1391 - BASE_ELEVATION_M, 1391 - BASE_ELEVATION_M]);
    expect([out[10], out[13], out[16]]).toEqual([-20, -20, -20]);
    expect(tris[1]).toBe(-20);
    expect(levelBoatWater(tris, [])).toBe(tris);
  });
});

describe('waterFlat', () => {
  const waters = heroWaters({ lake: hero(recipe({ elevation: 1391 })) });
  it('is true on the water and on the shore within the margin, false further out', () => {
    expect(waterFlat(waters, at.x, at.z)).toBe(true);
    expect(waterFlat(waters, at.x + 46 + WATER_FLAT_MARGIN_M - 0.5, at.z)).toBe(true);
    expect(waterFlat(waters, at.x + 46 + WATER_FLAT_MARGIN_M + 0.5, at.z)).toBe(false);
    expect(waterFlat(waters, at.x, at.z - 31 - WATER_FLAT_MARGIN_M - 0.5)).toBe(false);
    expect(waterFlat([], at.x, at.z)).toBe(false);
  });
  it('reaches at least one grid cell past the outline, so no contour card stands at the water edge', () => {
    expect(WATER_FLAT_MARGIN_M).toBeGreaterThanOrEqual(HEIGHT_STEP);
  });
});
