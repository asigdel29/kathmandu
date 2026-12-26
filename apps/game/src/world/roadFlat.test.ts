// The road rule on the relief: no card on a road over a hill, what a landmark says about it, and the live client's check.
import { describe, expect, it } from 'vitest';
import { HEIGHTMAP_N, lonLatToLocal, tileOrigin, TILE_SIZE_M, type TileId } from '@ktm/geo';
import { packRoadFlat, readRoadFlat } from '@ktm/geo/road-mask';
import { Manifest, PaperRecipe } from '@ktm/schema';
import { reliefFromData, reliefOf } from '../paper/page/contour.ts';
import { readManifest } from './manifest.ts';
import { landmarkGround, roadGround } from './roadFlat.ts';

const N = HEIGHTMAP_N, CELL = TILE_SIZE_M / (N - 1), F = N + 2;

describe('roadGround', () => {
  it('leaves no card on a road that climbs a hill, and cards beside it', () => {
    // a ridge that runs east to west, and a road on a slant over it, so that it cuts the grid's cells at every angle
    const h = new Float32Array(N * N);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) h[r * N + c] = Math.max(0, 60 - Math.abs(r * CELL - 400) * 0.5) + c * CELL * 0.01;
    const id: TileId = 'x10_y10', road = Float32Array.from([100, 0, 640, 800, 8]);
    const is = roadGround(readRoadFlat(packRoadFlat([id], (t) => (t === id ? road : undefined))), landmarkGround({}))(id);
    const flat = new Uint8Array(F * F);
    for (let r = 0; r < F; r++) for (let c = 0; c < F; c++) if (is((c - 1) * CELL, (r - 1) * CELL)) flat[r * F + c] = 2;
    const hill = reliefFromData(h, N, CELL, reliefOf({ h, height: h, neighbours: [], flat, n: N, cellM: CELL }));
    for (let s = 0; s <= 1; s += 0.001) for (const side of [-4, 0, 4]) {
      const x = 100 + 540 * s, z = 800 * s;
      expect(hill.visualY(x + side * 0.83, z - side * 0.56)).toBeUndefined();
    }
    expect(hill.visualY(600, 400)).toBeDefined();
  });
});

describe('landmarkGround', () => {
  const at = lonLatToLocal(85.32, 27.7);
  const hero = { tile: 'x22_y17', lat: 27.7, lon: 85.32, rotationDeg: 0, scale: 1, legacy: false, paper: { version: 1, kit: 'ensemble', seed: 3, params: { parts: [{ kit: 'pagoda', at: [0, 0], params: { width: 8, tiers: 2, storeyHeight: 3 } }] } }, footprint: [[-10, -10], [10, -10], [10, 10], [-10, 10]] };
  const world = (extra: object, top: object = {}) => ({ version: 1, generatedAt: '2026-12-25T00:00:00Z', tileSize: 800, baseUrl: 'https://example.org/', grid: { cols: 1, rows: 1, xMin: 0, zMax: 0 }, tiles: {}, heroes: { a: { ...hero, ...extra } }, ...top });

  it('keeps the card about a footprint, or prints none where the landmark asks for smooth ground', () => {
    for (const [extra, mark] of [[{}, 'card'], [{ ground: 'smooth' }, 'smooth']] as const) {
      const of = landmarkGround(readManifest(world(extra)).heroes);
      expect([of(at.x, at.z), of(at.x + 27, at.z), of(at.x + 30, at.z)]).toEqual([mark, mark, undefined]);
      // and a road there: the card stays, or goes, as the landmark says
      const id: TileId = 'x22_y17', o = tileOrigin(id);
      expect(roadGround(() => () => true, of)(id)(at.x - o.x, at.z - o.z)).toBe(mark === 'smooth');
    }
  });

  it('leaves the live client alone: a manifest with the new keys reads and builds the same landmark', () => {
    // a client from before the keys reads the entry and hands the recipe, unchanged, to its strict check
    const plain = readManifest(world({})), keyed = readManifest(world({ ground: 'smooth' }, { roadFlat: { hash: 'a'.repeat(64), blocks: '2_2' } }));
    expect(PaperRecipe.parse(keyed.heroes.a!.paper)).toEqual(PaperRecipe.parse(plain.heroes.a!.paper));
    expect(Manifest.safeParse(world({ ground: 'smooth' }, { roadFlat: { hash: 'a'.repeat(64), blocks: '2_2' } })).success).toBe(Manifest.safeParse(world({})).success);
    // and why the key is not in the recipe
    expect(PaperRecipe.safeParse({ ...hero.paper, site: { ground: 'smooth' } }).success).toBe(false);
  });
});
