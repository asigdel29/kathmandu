import { readFileSync, writeFileSync } from 'node:fs';
import { HEIGHTMAP_N, tileOrigin } from '@ktm/geo';
import { Nav } from '@ktm/schema';
import { expect, it } from 'vitest';
import { fixtureInputs } from '../../test/fixture-tile.ts';
import { buildTile } from '../build/tile.ts';
import { splitPolylineByGrid, type XZ } from '../geom/split.ts';
import { seamErrors } from './validate.ts';

const WEST = 'x14_y17', EAST = 'x15_y17';

/**
 * Builds two neighbouring tiles from one world-space way, split exactly like the partition step does,
 * and returns the seam errors reported for the pair (checked from both sides).
 */
async function seamOf(highway: string, worldPts: XZ[]): Promise<{ errors: string[]; west: Nav; east: Nav }> {
  const inp = fixtureInputs();
  const flat = new Uint8Array(new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N).fill(1350).buffer);
  writeFileSync(`${inp.terrainDir}/${EAST}.f32`, flat);
  const pieces = splitPolylineByGrid(worldPts);
  const navs = new Map<string, Nav>();
  for (const id of [WEST, EAST]) {
    const o = tileOrigin(id);
    const lines = pieces.filter((p) => p.tile === id).map((p, k) => JSON.stringify({
      id: `w${k}`, kind: 'road',
      geometry: { type: 'LineString', coordinates: p.pts.map(([x, z]) => [x - o.x, z - o.z]) },
      properties: { highway, borderStart: p.borderStart, borderEnd: p.borderEnd },
    }));
    writeFileSync(`${inp.featuresDir}/${id}.geojsonl`, lines.map((l) => `${l}\n`).join(''));
    const dir = `${inp.outRoot}/${id}`;
    await buildTile(id, { ...inp, outDir: dir, quiet: true });
    navs.set(id, Nav.parse(JSON.parse(readFileSync(`${dir}/nav.json`, 'utf8'))));
  }
  const errors = [
    ...seamErrors(WEST, navs.get(WEST)!, (id) => navs.get(id)),
    ...seamErrors(EAST, navs.get(EAST)!, (id) => navs.get(id)),
  ];
  return { errors, west: navs.get(WEST)!, east: navs.get(EAST)! };
}

/** World point at local (x, z) of the west tile; the east tile starts at local x = 800. */
const inWest = (x: number, z: number): XZ => { const o = tileOrigin(WEST); return [o.x + x, o.z + z]; };

it('passes the seam check for a footway crossing the border between two tiles', async () => {
  const { errors, west, east } = await seamOf('footway', [inWest(700, 300), inWest(900, 300)]);
  expect(errors).toEqual([]);
  const borderIds = (n: Nav) => n.nodes.filter((p) => p.border).map((p) => p.id);
  expect(borderIds(west)).toHaveLength(1);
  expect(borderIds(east)).toEqual(borderIds(west));
});

it('passes the seam check when a footway runs along a road across the border', async () => {
  const road = await seamOf('residential', [inWest(600, 400), inWest(1000, 400)]);
  expect(road.errors).toEqual([]);
  const foot = await seamOf('footway', [inWest(790, 120), inWest(810, 180)]);
  expect(foot.errors).toEqual([]);
});

it('passes the seam check for a footway that ends exactly on the border', async () => {
  const { errors, west, east } = await seamOf('footway', [inWest(700, 500), inWest(800, 500)]);
  expect(errors).toEqual([]);
  // Both sides agree on whether the end point is a border node.
  expect(east.nodes.filter((n) => n.border).map((n) => n.id)).toEqual(west.nodes.filter((n) => n.border).map((n) => n.id));
});

it('passes the seam check for a footway that starts exactly on the border', async () => {
  const { errors } = await seamOf('footway', [inWest(800, 600), inWest(900, 600)]);
  expect(errors).toEqual([]);
});
