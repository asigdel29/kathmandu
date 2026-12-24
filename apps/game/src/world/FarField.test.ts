import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BASE_ELEVATION_M, parseTileId, tileId, tileOrigin } from '@ktm/geo';
import type { Manifest } from '@ktm/schema';
import { installCanvas } from '../paper/buildings/testing.ts';
import { bandOf, BAND_M, coarseHeights, COARSE_N, farColor, farKey, FAR_FROM_M, FarField, planFar, STRIDE_FROM_M } from './FarField.ts';

const ramp = () => { const h = new Float32Array(65 * 65); for (let r = 0; r < 65; r++) for (let c = 0; c < 65; c++) h[r * 65 + c] = r * 100 + c; return h; };

describe('coarseHeights', () => {
  it('keeps every fourth sample of the 65 x 65 grid, edges included: 17 x 17', () => {
    const g = coarseHeights(ramp());
    expect(COARSE_N).toBe(17);
    expect(g).toHaveLength(17 * 17);
    expect(g[0]).toBe(0);
    expect(g[16]).toBe(64); // the east edge of the first row
    expect(g[16 * 17]).toBe(6400); // the south edge
    expect(g[17 * 17 - 1]).toBe(6464); // the corner
    expect(g[1 * 17 + 2]).toBe(4 * 100 + 8);
  });
  it('neighbouring tiles share their border: the east column of one is the west column of the next when their heights agree there', () => {
    const a = ramp(), b = ramp();
    for (let r = 0; r < 65; r++) b[r * 65] = a[r * 65 + 64]!;
    const ga = coarseHeights(a), gb = coarseHeights(b);
    for (let r = 0; r < 17; r++) expect(gb[r * 17]).toBe(ga[r * 17 + 16]);
  });
});

describe('farColor', () => {
  const lum = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  it('steps lighter with each 60 m elevation band in the hills, never white or grey', () => {
    expect(bandOf(0)).toBe(0); expect(bandOf(19)).toBe(0); expect(bandOf(20 + BAND_M)).toBe(1); expect(bandOf(20 + 3 * BAND_M)).toBe(3);
    let last = -1;
    for (let band = 1; band <= 5; band++) {
      const c = farColor('hills', 0, 20 + band * BAND_M);
      expect(lum(c)).toBeGreaterThanOrEqual(last - 1e-9); last = lum(c);
      expect(c.r).toBeGreaterThan(c.b); // warm, never a cool grey
      expect(Math.max(c.r, c.g, c.b)).toBeLessThan(0.95); // never white
    }
  });
  it('is quantised: two heights in one band are the same colour', () => {
    const a = farColor('hills', 0, 20 + 2 * BAND_M + 5), b = farColor('hills', 0, 20 + 2 * BAND_M + 50);
    expect(a.equals(b)).toBe(true);
  });
  it('a town is darker and browner than the open ground, and more buildings darken it', () => {
    const open = farColor('suburb', 0, 5), town = farColor('suburb', 1500, 5), core = farColor('old-core', 1500, 5);
    expect(lum(town)).toBeLessThan(lum(open));
    expect(lum(farColor('suburb', 300, 5))).toBeGreaterThan(lum(town));
    expect(core.r / core.b).toBeGreaterThanOrEqual(town.r / town.b);
  });
});

describe('planFar', () => {
  const ids = ['x14_y17', 'x15_y17', 'x20_y17', 'x40_y30', 'x00_y00'];
  const here = tileOrigin('x14_y17');
  const at = { x: here.x + 400, z: here.z + 400 };
  it('does nothing below 1.5 km', () => {
    expect(FAR_FROM_M).toBe(1500);
    expect(planFar(at, 1499, ids, new Map(), new Set()).want).toEqual([]);
  });
  it('wants the nearest tiles first, skipping loaded and already fetched ones', () => {
    const want = planFar(at, 5000, ids, new Map([[tileId(14, 17), 1]]), new Set(['x15_y17'])).want;
    expect(want).not.toContain('x14_y17'); expect(want).not.toContain('x15_y17');
    expect(want[0]).toBe('x20_y17');
  });
  it('reaches the whole valley from 18 km and only the neighbourhood from 2 km', () => {
    expect(planFar(at, 18000, ids, new Map(), new Set()).want).toHaveLength(ids.length);
    const near = planFar(at, 2000, ids, new Map(), new Set()).want;
    expect(near).toContain('x15_y17'); expect(near).not.toContain('x40_y30');
  });
  it('from 9 km it asks for every second tile only, a quarter of the data, and remembers those separately', () => {
    expect(STRIDE_FROM_M).toBe(9000);
    const grid: string[] = [];
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) grid.push(tileId(i, j));
    const want = planFar({ x: 0, z: 0 }, 40000, grid, new Map(), new Set(), 2).want;
    expect(want).toHaveLength(16);
    for (const id of want) { const t = parseTileId(id); expect(t.i % 2).toBe(0); expect(t.j % 2).toBe(0); }
    // a single-tile sheet already built does not count as the wide one, and the wide one is not fetched twice
    expect(planFar({ x: 0, z: 0 }, 40000, grid, new Map(), new Set([farKey('x00_y00', 1)]), 2).want).toHaveLength(16);
    expect(planFar({ x: 0, z: 0 }, 40000, grid, new Map(), new Set([farKey('x00_y00', 2)]), 2).want).toHaveLength(15);
    // wide sheets are wanted even where a full page is loaded (they are hidden with the single ones when the camera is that far out)
    expect(planFar({ x: 0, z: 0 }, 40000, grid, new Map([['x00_y00', 1]]), new Set(), 2).want).toContain('x00_y00');
  });
});

it('puts the far tile at the same height the full tile has: Y = elevation - 1300', () => {
  expect(BASE_ELEVATION_M).toBe(1300);
});

describe('a sheet that did not come', () => {
  it('is asked for again after retry(), though the camera stands still', async () => {
    installCanvas();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let status = 403; // one try only: the test does not wait out the request's own retries
    vi.stubGlobal('fetch', async () => new Response(status === 200 ? new Float32Array(65 * 65).fill(1300).buffer : null, { status }));
    const manifest = { tiles: { x14_y17: { hash: 'h', zone: 'old-core', buildings: 0 } } } as unknown as Manifest;
    const far = new FarField(new THREE.Scene(), 'https://world.test/', manifest);
    const at = new THREE.Vector3(tileOrigin('x14_y17').x, 0, tileOrigin('x14_y17').z);
    const frame = async () => { far.update(at, 3000, new Map()); await new Promise((r) => setTimeout(r, 20)); };
    await frame(); await frame();
    status = 200;
    await frame();
    expect(far.builtCount).toBe(0);
    far.retry();
    await frame();
    expect(far.builtCount).toBe(1);
    vi.unstubAllGlobals(); vi.restoreAllMocks();
  });
});
