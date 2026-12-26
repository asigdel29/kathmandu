/**
 * The ground the landmarks stand on, on a patch of the height grid around each one, as the guard test reads it
 * (heroGround.test.ts) and `tools/hero-ground/make-fixture.ts` writes it. A patch holds enough cells around a landmark
 * for the contour relief under it to be the same as on the whole tile.
 */
import { lonLatToLocal, footprintInHeroFrame, HEIGHTMAP_N, TILE_SIZE_M, tileOrigin } from '@ktm/geo';
import type { Hero, PaperRecipe } from '@ktm/schema';

/** The height grid's spacing, m. */
export const CELL_M = TILE_SIZE_M / (HEIGHTMAP_N - 1);
/** Cells of ground a patch keeps around a landmark: more than the window the contour relief measures a hill in. */
export const PATCH_MARGIN = 10;
/** A stored height is metres over the page's base times this (5 cm steps). */
export const HEIGHT_SCALE = 20;

/** A square of the valley's height grid: `n` points a side from the grid point (col, row), row growing south. */
export interface Patch { col: number; row: number; n: number }

/** One landmark in the world: what its recipe says and where its frame lies. */
export interface PlacedHero {
  slug: string;
  lat: number;
  lon: number;
  rotationDeg: number;
  paper: PaperRecipe;
  footprint: [number, number][];
  /** `smooth`: the game prints no contour card on or about the footprint. */
  ground?: 'smooth';
  /** A point of the hero's frame (x east, z south, before its rotation) in world metres. */
  world(x: number, z: number): [number, number];
}

/** The north-west corner of the height grid, world metres. */
export const gridOrigin = () => tileOrigin('x00_y00');

/**
 * What a stored fixture was made from, as one string: the pinned tiles it read, and where each landmark lies with its
 * standing water. Its hash is stored with the heights, so that a fixture from older inputs does not pass.
 */
export function inputsOf(heroes: readonly PlacedHero[], tiles: readonly string[], manifest: { tiles: Record<string, { hash: string }> }): string {
  return JSON.stringify([
    [...tiles].sort().map((id) => [id, manifest.tiles[id]?.hash]),
    heroes.map((h) => [h.slug, h.lat, h.lon, h.rotationDeg, h.paper.site?.water ?? null]),
  ]);
}

/** Place a landmark from its two repository files. */
export function placeHero(hero: Hero, paper: PaperRecipe): PlacedHero {
  const a = lonLatToLocal(hero.lon, hero.lat), t = (-hero.rotationDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return {
    slug: hero.slug, lat: hero.lat, lon: hero.lon, rotationDeg: hero.rotationDeg, paper,
    footprint: footprintInHeroFrame(hero.footprint, hero, hero.rotationDeg),
    ...(hero.ground ? { ground: hero.ground } : {}),
    world: (x, z) => [a.x + x * c + z * s, a.z - x * s + z * c],
  };
}

/** The patch that holds a landmark's footprint, anchor and parts, with the margin around them. */
export function patchOf(h: PlacedHero): Patch {
  const o = gridOrigin(), parts = 'parts' in h.paper.params ? (h.paper.params.parts as { at: [number, number] }[]) : [];
  const points = [...h.footprint, ...parts.map((p) => p.at), [0, 0] as [number, number]].map(([x, z]) => h.world(x, z));
  const cols = points.map(([x]) => (x - o.x) / CELL_M), rows = points.map(([, z]) => (z - o.z) / CELL_M);
  const col = Math.floor(Math.min(...cols)) - PATCH_MARGIN, row = Math.floor(Math.min(...rows)) - PATCH_MARGIN;
  return { col, row, n: Math.max(Math.ceil(Math.max(...cols)) - col, Math.ceil(Math.max(...rows)) - row) + PATCH_MARGIN + 1 };
}
