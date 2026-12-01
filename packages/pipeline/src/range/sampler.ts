import type { RangeRingSpec } from '@ktm/geo';
import { localToLonLat } from '@ktm/geo';
import { decodeTerrarium, lonLatToPixel } from '../terrain/terrarium.ts';

export interface LonLatBounds { west: number; east: number; south: number; north: number }
export interface TileSource { tile(tx: number, ty: number): Promise<Uint8Array> }

/** Lon/lat bounds of a ring's samples, plus one cell on every side (the 3 x 3 patches reach out into it). */
export function ringBounds(spec: RangeRingSpec): LonLatBounds {
  const s = spec.spacing;
  const corners = [
    localToLonLat(spec.x0 - s, spec.z0 - s),
    localToLonLat(spec.x0 + spec.cols * s, spec.z0 - s),
    localToLonLat(spec.x0 - s, spec.z0 + spec.rows * s),
    localToLonLat(spec.x0 + spec.cols * s, spec.z0 + spec.rows * s),
  ];
  return {
    west: Math.min(...corners.map((c) => c.lon)), east: Math.max(...corners.map((c) => c.lon)),
    south: Math.min(...corners.map((c) => c.lat)), north: Math.max(...corners.map((c) => c.lat)),
  };
}

/**
 * Synchronous bilinear elevation over Terrarium tiles of one zoom. Tiles are loaded up front with `prefetch`; then
 * `elevationAt` reads them without awaiting, which is what a sampler such as `sampleRing` needs. Same arithmetic as
 * `sampleElevation` in ../terrain/terrarium.ts.
 */
export class SyncTerrain {
  private tiles = new Map<string, Uint8Array>();
  constructor(readonly z: number, private source: TileSource) {}

  /** Loads every tile the bounds touch (one pixel of margin for the bilinear read). Returns how many tiles cover them. */
  async prefetch(b: LonLatBounds): Promise<number> {
    const nw = lonLatToPixel(b.west, b.north, this.z), se = lonLatToPixel(b.east, b.south, this.z);
    const tx0 = Math.floor((nw.x - 1) / 256), tx1 = Math.floor((se.x + 1) / 256);
    const ty0 = Math.floor((nw.y - 1) / 256), ty1 = Math.floor((se.y + 1) / 256);
    let count = 0;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const key = `${tx}/${ty}`;
        if (!this.tiles.has(key)) this.tiles.set(key, await this.source.tile(tx, ty));
        count++;
      }
    }
    return count;
  }

  /** Metres above sea level at a point; throws if the point's tile was not prefetched. */
  elevationAt(lon: number, lat: number): number {
    const p = lonLatToPixel(lon, lat, this.z);
    const fx = p.x - 0.5, fy = p.y - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const a = this.pixel(x0, y0), b = this.pixel(x0 + 1, y0), c = this.pixel(x0, y0 + 1), d = this.pixel(x0 + 1, y0 + 1);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }

  private pixel(gx: number, gy: number): number {
    const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256);
    const data = this.tiles.get(`${tx}/${ty}`);
    if (!data) throw new Error(`terrarium z${this.z} tile ${tx}/${ty} was not prefetched`);
    const i = ((gy - ty * 256) * 256 + (gx - tx * 256)) * 4;
    return decodeTerrarium(data[i]!, data[i + 1]!, data[i + 2]!);
  }
}

/** Metres above sea level at a world point (X east, Z = -north) through a SyncTerrain. */
export function worldElevation(terrain: SyncTerrain): (x: number, z: number) => number {
  return (x, z) => {
    const p = localToLonLat(x, z);
    return terrain.elevationAt(p.lon, p.lat);
  };
}
