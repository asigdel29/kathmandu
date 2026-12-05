import { expect, it } from 'vitest';
import { LOD1_VERSION } from '@ktm/geo';
import { extrudeBuilding, type BuildingInput, type XZ } from './buildings.ts';
import { MeshBuilder } from '../gltf/mesh.ts';
import { LOD1_MAX_RING, LOD1_MIN_AREA_M2, lod1Hash, lod1Meshes, simplifyRing } from './lod1.ts';

const rect = (x: number, z: number, w: number, d: number): XZ[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const input = (rings: XZ[][], o: Partial<BuildingInput> = {}): BuildingInput => ({ rings, baseY: 0, height: 9, style: 2, roof: 'flat', grade: 3, ...o });

it('hashes the variant from the tile hash and the variant version, apart from the tile hash itself', () => {
  const h = 'a'.repeat(64);
  const v = lod1Hash(h);
  expect(v).toMatch(/^[0-9a-f]{64}$/);
  expect(v).not.toBe(h);
  expect(lod1Hash(h)).toBe(v);
  expect(lod1Hash('b'.repeat(64))).not.toBe(v);
  expect(lod1Hash(h, LOD1_VERSION + 1)).not.toBe(v);
});

it('simplifies a ring: a wobbly side collapses, the corners stay, and a ring never exceeds the vertex cap', () => {
  const wobbly: XZ[] = [[0, 0], [5, 0.2], [10, 0], [10, 10], [0, 10]];
  expect(simplifyRing(wobbly, 1.5, 8)).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
  // a 40-gon circle of 10 m radius still fits the cap
  const circle: XZ[] = Array.from({ length: 40 }, (_, i) => [10 * Math.cos((i / 40) * 2 * Math.PI), 10 * Math.sin((i / 40) * 2 * Math.PI)]);
  const s = simplifyRing(circle, 0.3, LOD1_MAX_RING);
  expect(s.length).toBeLessThanOrEqual(LOD1_MAX_RING);
  expect(s.length).toBeGreaterThanOrEqual(3);
});

it('keeps a rectangle as one block: four wall quads and a two-triangle roof, nothing else', () => {
  const m = lod1Meshes([input([rect(0, 0, 10, 8)])]);
  expect(m.buildings).toBe(1);
  expect(m.walls.indices.length / 3).toBe(8);
  expect(m.roofs.indices.length / 3).toBe(2);
  // the walls rise from the base to the eaves and the lid sits on them
  const ys = Array.from(m.roofs.positions).filter((_, i) => i % 3 === 1);
  expect(new Set(ys)).toEqual(new Set([9]));
  expect(Math.max(...Array.from(m.walls.positions).filter((_, i) => i % 3 === 1))).toBe(9);
  expect(Array.from(m.roofs.normals).filter((_, i) => i % 3 === 1).every((y) => y === 1)).toBe(true);
});

it('fills courtyards, drops buildings too small to read, and reads walls and roofs from the same footprint as the full tile', () => {
  const yard = input([rect(0, 0, 20, 20), rect(5, 5, 8, 8)]);
  const full = new MeshBuilder(), fullRoofs = new MeshBuilder();
  extrudeBuilding(yard, full, fullRoofs);
  const m = lod1Meshes([yard, input([rect(40, 40, 3, 3)])]);
  expect(m.buildings).toBe(1);
  expect(m.dropped).toBe(1);
  expect(LOD1_MIN_AREA_M2).toBeGreaterThan(9);
  // 4 outer quads only, one block: fewer faces than the full tile's outer plus inner walls
  expect(m.walls.indices.length).toBeLessThan(full.finish().indices.length);
  expect(m.roofs.indices.length / 3).toBe(2);
});

it('prints a gabled building as a tile roof a little above its eaves', () => {
  const flat = lod1Meshes([input([rect(0, 0, 20, 8)], { style: 0 })]);
  const gabled = lod1Meshes([input([rect(0, 0, 20, 8)], { style: 0, roof: 'pitched' })]);
  const topOf = (d: { positions: Float32Array }) => Math.max(...Array.from(d.positions).filter((_, i) => i % 3 === 1));
  expect(topOf(gabled.roofs)).toBeGreaterThan(topOf(flat.roofs));
  expect(topOf(gabled.roofs)).toBeLessThan(9 + 0.35 * 8);
  expect(gabled.roofs.styles[0]).not.toBe(flat.roofs.styles[0]);
  expect(gabled.walls.styles[0]).toBe(flat.walls.styles[0]);
});

it('unites touching buildings of one style and eave height into a single block, and keeps different ones apart', () => {
  const row = lod1Meshes([input([rect(0, 0, 10, 8)]), input([rect(10, 0, 10, 8)]), input([rect(20, 0, 10, 8)])]);
  // three terraced houses: one outline, so four wall quads and one two-triangle lid
  expect(row.buildings).toBe(1);
  expect(row.walls.indices.length / 3).toBe(8);
  expect(row.roofs.indices.length / 3).toBe(2);
  // a taller neighbour is its own block; so is a gap
  expect(lod1Meshes([input([rect(0, 0, 10, 8)]), input([rect(10, 0, 10, 8)], { height: 15 })]).buildings).toBe(2);
  expect(lod1Meshes([input([rect(0, 0, 10, 8)]), input([rect(40, 0, 10, 8)])]).buildings).toBe(2);
});
