/**
 * The ground under a paper hero, as the page it is printed on follows it. Pure functions of the loaded terrain, so the
 * print worker can lay the same stairs and terraces the main thread would (a card printed with a different ground
 * would not be taken from the record: it would be drawn again on the main thread).
 */
import { BASE_ELEVATION_M, heightAt as gridHeight, inGrid, lonLatToLocal, parseTileId, tileId, tileIndexAt, tileOrigin, type TileId } from '@ktm/geo';
import type { ManifestHero } from '@ktm/schema';

export type HeightFn = (worldX: number, worldZ: number) => number | undefined;

/** A point of the hero's frame (x east, z south, before its rotation) in world metres: the turn the page under the hero is laid with. */
export function frameToWorld(hero: Pick<ManifestHero, 'lat' | 'lon' | 'rotationDeg'>): (x: number, z: number) => [number, number] {
  const a = lonLatToLocal(hero.lon, hero.lat), t = -hero.rotationDeg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return (x, z) => [a.x + x * c + z * s, a.z - x * s + z * c];
}

/** The ground at the hero's anchor, m above sea level (BASE_ELEVATION_M where no tile holds it): what the hero group stands on. */
export function anchorHeight(hero: Pick<ManifestHero, 'lat' | 'lon'>, heightAt: HeightFn): number {
  const a = lonLatToLocal(hero.lon, hero.lat);
  return heightAt(a.x, a.z) ?? BASE_ELEVATION_M;
}

/** The ground height over the anchor at a point of the hero's frame (x east, z south, before its rotation): what a printed page on the terrain follows. */
export function frameHeightAt(hero: Pick<ManifestHero, 'lat' | 'lon' | 'rotationDeg'>, heightAt: HeightFn): (x: number, z: number) => number {
  const a = lonLatToLocal(hero.lon, hero.lat), y0 = heightAt(a.x, a.z) ?? BASE_ELEVATION_M, t = -hero.rotationDeg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return (x, z) => (heightAt(a.x + x * c + z * s, a.z - x * s + z * c) ?? y0) - y0;
}

/** One loaded terrain tile: its grid id and its heights (m above sea level). */
export interface TileHeights { id: TileId; height: Float32Array }

/** `streamer.heightAt` over a list of tiles: the height at a world point, undefined where none of them holds it. */
export function heightFnOf(tiles: readonly TileHeights[]): HeightFn {
  const byIndex = new Map<number, Float32Array>();
  for (const t of tiles) { const { i, j } = parseTileId(t.id); byIndex.set(i * 4096 + j, t.height); }
  return (x, z) => {
    const c = tileIndexAt(x, z);
    if (!inGrid(c.i, c.j)) return undefined;
    const hm = byIndex.get(c.i * 4096 + c.j);
    if (!hm) return undefined;
    const o = tileOrigin(tileId(c.i, c.j));
    return gridHeight(hm, x - o.x, z - o.z);
  };
}
