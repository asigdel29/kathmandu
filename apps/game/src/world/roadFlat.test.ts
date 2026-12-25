// The flat decree under roads: no card on a road over a hill, and two neighbour tiles agree on their shared border.
import { describe, expect, it } from 'vitest';
import { HEIGHTMAP_N, TILE_SIZE_M } from '@ktm/geo';
import { reliefFromData, reliefOf } from '../paper/page/contour.ts';
import { Manifest, PaperRecipe, type Nav } from '@ktm/schema';
import { lonLatToLocal } from '@ktm/geo';
import { readManifest } from './manifest.ts';
import { landmarkGround, roadFlat, roadSegments, type NearRoads } from './roadFlat.ts';

const N = HEIGHTMAP_N, CELL = TILE_SIZE_M / (N - 1), F = N + 2;
/** A ridge that runs east to west through both tiles; x in the frame of the west tile. */
const height = (x: number, z: number) => Math.max(0, 60 - Math.abs(z - 400) * 0.5) + x * 0.01;
const grid = (dc: number, dr: number) => { const h = new Float32Array(N * N); for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) h[r * N + c] = height(c * CELL + dc * TILE_SIZE_M, r * CELL + dr * TILE_SIZE_M); return h; };
/** The relief of the tile `east` tiles east of the west one, as the page asks for it. */
function relief(east: number, near: NearRoads[]) {
  const is = roadFlat(near), flat = new Uint8Array(F * F);
  for (let r = 0; r < F; r++) for (let c = 0; c < F; c++) if (is((c - 1) * CELL, (r - 1) * CELL)) flat[r * F + c] = 1;
  const h = grid(east, 0), neighbours: (Float32Array | undefined)[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) neighbours.push(dr || dc ? grid(east + dc, dr) : undefined);
  return reliefFromData(h, N, CELL, reliefOf({ h, height: h, neighbours, flat, n: N, cellM: CELL }));
}

describe('roadFlat', () => {
  it('leaves no card on a road that climbs a hill, and cards beside it', () => {
    // along a slant, so that it cuts the grid's cells at every angle
    const road = Float32Array.from([100, 0, 640, 800, 8]);
    const hill = relief(0, [{ dc: 0, dr: 0, roads: road }]);
    for (let s = 0; s <= 1; s += 0.001) for (const side of [-4, 0, 4]) {
      const x = 100 + 540 * s, z = 800 * s;
      expect(hill.visualY(x + side * 0.83, z - side * 0.56)).toBeUndefined();
    }
    expect(hill.visualY(600, 400)).toBeDefined();
  });

  it('takes the roads that cars drive on, and no footpath or stair', () => {
    const edge = (cls: string, lanes: number) => ({ from: 'a', to: 'b', cls, lanes, oneway: false, speed: 20, width: 4 });
    const nav = { nodes: [{ id: 'a', x: 0, y: 0, z: 0 }, { id: 'b', x: 10, y: 0, z: 0 }], edges: [edge('residential', 1), edge('footway', 1), edge('steps', 0), edge('service', 0)] } as unknown as Nav;
    expect([...roadSegments(nav)]).toEqual([0, 0, 10, 0, 4]);
  });

  it('gives two neighbours the same border from a road that only one of them holds', () => {
    // just east of the border, along it: none of its points is in the west tile
    const road = Float32Array.from([5, 0, 5, 800, 8]);
    const west = relief(0, [{ dc: 1, dr: 0, roads: road }]), east = relief(1, [{ dc: 0, dr: 0, roads: road }]);
    const column = (r: ReturnType<typeof relief>, c: number) => Array.from({ length: N }, (_, i) => [r.psi[i * N + c]! >= 0, r.pageY[i * N + c]!]);
    expect(column(west, N - 1)).toEqual(column(east, 0));
    // and it is that road that decides it
    expect(column(relief(0, []), N - 1)).not.toEqual(column(east, 0));
  });
});

describe('landmarkGround', () => {
  const at = lonLatToLocal(85.32, 27.7);
  const hero = { tile: 'x22_y17', lat: 27.7, lon: 85.32, rotationDeg: 0, scale: 1, legacy: false, paper: { version: 1, kit: 'ensemble', seed: 3, params: { parts: [{ kit: 'pagoda', at: [0, 0], params: { width: 8, tiers: 2, storeyHeight: 3 } }] } }, footprint: [[-10, -10], [10, -10], [10, 10], [-10, 10]] };
  const world = (extra: object) => ({ version: 1, generatedAt: '2026-12-25T00:00:00Z', tileSize: 800, baseUrl: 'https://example.org/', grid: { cols: 1, rows: 1, xMin: 0, zMax: 0 }, tiles: {}, heroes: { a: { ...hero, ...extra } } });

  it('keeps the card about a footprint, or prints none where the landmark asks for smooth ground', () => {
    for (const [extra, mark] of [[{}, 'card'], [{ ground: 'smooth' }, 'smooth']] as const) {
      const of = landmarkGround(readManifest(world(extra)).heroes);
      expect([of(at.x, at.z), of(at.x + 27, at.z), of(at.x + 30, at.z)]).toEqual([mark, mark, undefined]);
    }
  });

  it('leaves the recipe check alone: a manifest with the new key builds the same landmark', () => {
    // a client from before the key reads the entry and hands the recipe, unchanged, to its strict check
    const plain = readManifest(world({})).heroes.a!, keyed = readManifest(world({ ground: 'smooth' })).heroes.a!;
    expect(PaperRecipe.parse(keyed.paper)).toEqual(PaperRecipe.parse(plain.paper));
    expect(Manifest.safeParse(world({ ground: 'smooth' })).success).toBe(Manifest.safeParse(world({})).success);
    // and why the key is not in the recipe
    expect(PaperRecipe.safeParse({ ...hero.paper, site: { ground: 'smooth' } }).success).toBe(false);
  });
});
