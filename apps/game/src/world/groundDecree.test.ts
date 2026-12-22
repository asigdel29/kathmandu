import { describe, expect, it } from 'vitest';
import { lonLatToLocal, parseTileId, tileId, tileIndexAt, tileOrigin, type TileId } from '@ktm/geo';
import type { ManifestHero } from '@ktm/schema';
import fence from '../air/aerodrome.json';
import { AERODROME_BOX, decreeReaches, wetTiles } from './TileLoader.ts';
import { groundDecree } from './groundDecree.ts';

const ids = (x: number, z: number): TileId => { const c = tileIndexAt(x, z); return tileId(c.i, c.j); };

describe('ground flat by decree, asked for by the tiles it reaches', () => {
  it('holds the aerodrome box the fence gives', () => {
    const f = fence as [number, number][];
    expect(AERODROME_BOX).toEqual([Math.min(...f.map((p) => p[0])), Math.min(...f.map((p) => p[1])), Math.max(...f.map((p) => p[0])), Math.max(...f.map((p) => p[1]))]);
  });
  it('reaches the tiles of the airfield and a water hero\'s tile with its neighbours, and no other', () => {
    const [x0, z0, x1, z1] = AERODROME_BOX;
    const runway = ids((x0 + x1) / 2, (z0 + z1) / 2), lake = parseTileId('x11_y09');
    const wet = [lake];
    expect(decreeReaches(runway, wet)).toBe(true);
    expect(decreeReaches('x11_y09', wet)).toBe(true);
    expect(decreeReaches('x12_y10', wet)).toBe(true);
    expect(decreeReaches('x13_y09', wet)).toBe(false);
    expect(decreeReaches('x02_y30', [])).toBe(false);
    // a tile just past the fence box
    const o = tileOrigin(ids(x1 + 801, (z0 + z1) / 2));
    expect(o.x).toBeGreaterThan(x1);
    expect(decreeReaches(ids(x1 + 801, (z0 + z1) / 2), [])).toBe(false);
  });
  it('lists the tiles of the heroes with water', () => {
    const lake = { tile: 'x11_y09', paper: { site: { water: { elevation: 1286 } } } }, dry = { tile: 'x15_y17', paper: { site: { kind: 'page' } } };
    expect(wetTiles({ lake, dry, model: { tile: 'x14_y17' } } as unknown as Record<string, ManifestHero>)).toEqual([parseTileId('x11_y09')]);
  });
  it('is flat on the runway and on the water, and not in the old city', () => {
    const [x0, z0, x1, z1] = AERODROME_BOX;
    const a = lonLatToLocal(85.28216, 27.64877);
    const d = groundDecree({ lake: { lat: 27.64877, lon: 85.28216, rotationDeg: 0, footprint: [[-30, -30], [30, -30], [30, 30], [-30, 30]], paper: { site: { water: { elevation: 1286 } } } } as unknown as ManifestHero });
    expect(d.flat((x0 + x1) / 2, (z0 + z1) / 2)).toBe(true);
    expect(d.flat(a.x, a.z)).toBe(true);
    const asan = lonLatToLocal(85.3106, 27.7072);
    expect(d.flat(asan.x, asan.z)).toBe(false);
    expect(groundDecree({}).flat(a.x, a.z)).toBe(false);
  });
});
