import { gunzipSync, gzipSync } from 'node:zlib';
import { expect, it, describe } from 'vitest';
import { decodeRange, encodeRange, localToLonLat, RANGE_RINGS, sampleRing, type RangeRingSpec } from '@ktm/geo';
import { lonLatToPixel, sampleElevation, type PixelSource } from '../terrain/terrarium.ts';
import { ringBounds, SyncTerrain, type TileSource, worldElevation } from './sampler.ts';

/** Terrarium RGB of an elevation, in 1/256 m steps: r*256 + g + b/256 - 32768. */
function terrariumRgb(e: number): [number, number, number] {
  const v = Math.round((e + 32768) * 256);
  return [Math.floor(v / 65536), Math.floor(v / 256) % 256, v % 256];
}

/** A tile source whose 256 x 256 pixels hold a pixel-space elevation function (global pixel coordinates). */
function fakeTiles(elevation: (gx: number, gy: number) => number, requested: string[] = []): TileSource {
  return {
    async tile(tx, ty) {
      requested.push(`${tx}/${ty}`);
      const data = new Uint8Array(256 * 256 * 4);
      for (let j = 0; j < 256; j++) {
        for (let i = 0; i < 256; i++) {
          const [r, g, b] = terrariumRgb(elevation(tx * 256 + i, ty * 256 + j));
          const k = (j * 256 + i) * 4;
          data[k] = r; data[k + 1] = g; data[k + 2] = b; data[k + 3] = 255;
        }
      }
      return data;
    },
  };
}

const KATHMANDU = [[85.31, 27.71], [85.4, 27.6], [85.2, 27.8]] as const;
const AREA = { west: 85.1, east: 85.5, south: 27.5, north: 27.9 };
const SMALL: RangeRingSpec = { spacing: 500, x0: -2000, z0: -1500, cols: 9, rows: 7 };

describe('sync terrain sampler', () => {
  it('reads the bilinear values that sampleElevation reads, over a ramp that is not flat', async () => {
    // quarter-metre steps across pixels, so the bilinear mix is visible and exact in the Terrarium encoding
    const elev = (gx: number, gy: number): number => 1000 + (gx % 256) * 0.5 + (gy % 256) * 0.25;
    const pixels: PixelSource = { elevationAt: async (gx, gy) => elev(gx, gy) };
    const sync = new SyncTerrain(9, fakeTiles(elev));
    expect(await sync.prefetch(AREA)).toBeGreaterThan(0);
    for (const [lon, lat] of KATHMANDU) {
      const v = sync.elevationAt(lon, lat);
      expect(v).toBeGreaterThan(1000);
      expect(v).toBeCloseTo(await sampleElevation(pixels, lon, lat, 9), 6);
    }
  });

  it('keeps a plateau a plateau: a flat field samples to the same height everywhere, ring included', async () => {
    const sync = new SyncTerrain(9, fakeTiles(() => 1234));
    await sync.prefetch(AREA);
    for (const [lon, lat] of KATHMANDU) expect(sync.elevationAt(lon, lat)).toBeCloseTo(1234, 6);
    const ring = sampleRing(SMALL, worldElevation(sync));
    expect([...ring.heights].every((h) => h === 1234)).toBe(true);
  });

  it('fetches only the tiles the bounds touch, once each, and refuses points it did not prefetch', async () => {
    const requested: string[] = [];
    const sync = new SyncTerrain(9, fakeTiles(() => 500, requested));
    const count = await sync.prefetch(AREA);
    expect(new Set(requested).size).toBe(requested.length);
    expect(requested).toHaveLength(count);
    expect(() => sync.elevationAt(90, 27.7)).toThrow(/was not prefetched/);
  });

  it('the bounds of the inner ring lie inside the outer ring, and cover the samples', () => {
    const [inner, outer] = RANGE_RINGS as [RangeRingSpec, RangeRingSpec];
    const a = ringBounds(inner), b = ringBounds(outer);
    expect(a.west).toBeGreaterThanOrEqual(b.west); expect(a.east).toBeLessThanOrEqual(b.east);
    expect(a.south).toBeGreaterThanOrEqual(b.south); expect(a.north).toBeLessThanOrEqual(b.north);
    const corner = localToLonLat(inner.x0, inner.z0);
    expect(corner.lon).toBeGreaterThan(a.west); expect(corner.lat).toBeLessThan(a.north);
  });
});

describe('far range build', () => {
  it('a ring built from a synthetic field survives encode, gzip, gunzip and decode unchanged', () => {
    const field = (x: number, z: number): number =>
      1200 + 0.02 * x - 0.01 * z + 300 * Math.exp(-((x - 500) ** 2 + (z + 1000) ** 2) / 1e6);
    const ring = sampleRing(SMALL, field);
    expect(ring.heights.some((h) => h > 1300)).toBe(true);
    const gz = gzipSync(encodeRange([ring]), { level: 9 });
    const back = decodeRange(new Uint8Array(gunzipSync(gz)));
    expect(back).toEqual([ring]);
  });

  it('a summit between grid points keeps more of its height with the peak blend than with a plain mean', () => {
    const cone = (x: number, z: number): number => 2000 - Math.hypot(x - 250, z - 250) * 4;
    const mean = Math.max(...sampleRing(SMALL, cone, 0).heights);
    const blended = Math.max(...sampleRing(SMALL, cone, 0.5).heights);
    expect(blended).toBeGreaterThan(mean);
  });
});
