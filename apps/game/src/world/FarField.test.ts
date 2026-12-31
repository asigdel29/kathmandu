import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_ELEVATION_M, encodeOverviewHeights, GRID, overviewBlocks, OVERVIEW_COLS, OVERVIEW_ROWS, tileOrigin } from '@ktm/geo';
import { PaperMaterials } from '../paper/materials.ts';
import { BASE_FROM_M, FarField, wantedBlocks } from './FarField.ts';

const asked: string[] = [];
let broken = false;
const close = vi.fn();
/** As `vi.waitFor`, with time enough on a busy computer. */
const waitFor = (fn: () => void) => vi.waitFor(fn, { timeout: 20_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  asked.length = 0; broken = false; close.mockClear();
  // a plane that climbs 1 m each sample to the east
  const h = Float32Array.from({ length: OVERVIEW_COLS * OVERVIEW_ROWS }, (_, n) => BASE_ELEVATION_M + (n % OVERVIEW_COLS));
  const bytes = gzipSync(encodeOverviewHeights(h));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    asked.push(String(url).split('/').pop()!);
    return broken ? new Response('', { status: 404 }) : new Response(String(url).endsWith('.bin') ? new Uint8Array(bytes) : 'picture');
  }));
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 4, close }));
});
afterEach(() => vi.unstubAllGlobals());

const centre = new THREE.Vector3(GRID.xMin + 18_000, 0, GRID.zMax - 13_600);
/** Looks straight down on the whole grid. */
const camera = new THREE.PerspectiveCamera(90, 1, 1, 1e6);
camera.position.set(centre.x, 60_000, centre.z); camera.lookAt(centre);
const up = async (maxSharp = 4) => {
  const f = new FarField(new THREE.Scene(), 'https://world.test/', { maxSharp, camera });
  await waitFor(() => expect(f.builtCount).toBe(overviewBlocks().length));
  return f;
};

describe('wantedBlocks', () => {
  const blocks = overviewBlocks().map((b) => ({ ...b, x: b.i * 800, z: b.row * 800 }));
  it('asks for none on foot or from so far that the whole picture is sharp enough', () => {
    expect(wantedBlocks(blocks, { x: 9000, z: 9000 }, 0, 9, () => true)).toEqual([]);
    expect(wantedBlocks(blocks, { x: 9000, z: 9000 }, BASE_FROM_M + 1, 9, () => true)).toEqual([]);
  });
  it('takes the block under the view first and never more than the limit', () => {
    const got = wantedBlocks(blocks, { x: 9000, z: 9000 }, 8000, 4, () => true);
    expect(got[0]!.key).toBe('2_2');
    expect(got).toHaveLength(4);
  });
  it('leaves a block out when tiles cover its ground or the camera does not see it', () => {
    const at = { x: 9000, z: 9000 };
    expect(wantedBlocks(blocks, at, 2000, 9, () => false)).toEqual([]);
    expect(wantedBlocks(blocks, at, 2000, 9, (x) => x >= 12_000).map((b) => b.key)).toEqual(['3_2']);
  });
});

describe('FarField', () => {
  it('stands over the whole grid as soon as the heights and one picture are in', async () => {
    const f = await up();
    expect(asked.sort()).toEqual(['base.webp', 'heights.bin']);
    expect(f.heightAt(GRID.xMin + 250, centre.z)).toBeCloseTo(2.5, 1);
    expect(f.heightAt(GRID.xMin - 1, centre.z)).toBeUndefined();
    f.dispose();
  });
  it('lets the picture of the whole valley go one time, at the first upload, which is of a copy', async () => {
    const f = await up(), copies = (f as unknown as { blocks: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> }[] }).blocks.map((b) => b.mesh.material.map!);
    expect(new Set(copies.map((t) => t.source)).size).toBe(1); // so there is one upload for all
    expect(close).not.toHaveBeenCalled();
    for (const t of copies) t.onUpdate!(t); // the renderer's call after an upload
    expect(close).toHaveBeenCalledTimes(1);
    f.dispose();
  });
  it('is cut out exactly where a tile is in, and comes back when the tile goes', async () => {
    const f = await up();
    const cut = (f as unknown as { mask: THREE.DataTexture }).mask, mask = cut.image.data as Uint8Array, sent = cut.version;
    f.update(centre, 0, new Map([['x02_y03', { lod: 1, group: new THREE.Group() }]]));
    expect(cut.version).toBe(sent + 1); // the graphics chip gets it
    const o = tileOrigin('x02_y03'), at = ((o.z - (GRID.zMax - GRID.rows * 800)) / 800) * GRID.cols + (o.x - GRID.xMin) / 800;
    expect(mask[at]).toBe(255);
    expect(mask.reduce((a, b) => a + b, 0)).toBe(255);
    f.update(centre, 0, new Map());
    expect(cut.version).toBe(sent + 2);
    expect(mask.some(Boolean)).toBe(false);
    f.dispose();
  });
  it('takes the place of a bare landmark tile for the free camera, and gives it back on foot', async () => {
    const f = await up(), mask = (f as unknown as { mask: THREE.DataTexture }).mask.image.data as Uint8Array, cut = () => mask.filter(Boolean).length;
    const bare = { lod: 2, group: new THREE.Group() }, town = { lod: 1, group: new THREE.Group() }, loaded = new Map([['x02_y03', bare], ['x03_y03', town]]);
    f.update(centre, 3000, loaded);
    expect([cut(), bare.group.visible, town.group.visible]).toEqual([1, false, true]);
    f.update(centre, 0, loaded);
    expect([cut(), bare.group.visible, town.group.visible]).toEqual([2, true, true]);
    f.dispose();
  });
  it('leaves a bare landmark tile in the picture until it stands itself', () => {
    const f = new FarField(new THREE.Scene(), 'https://world.test/', { maxSharp: 2, camera }), bare = { lod: 2, group: new THREE.Group() };
    f.update(centre, 3000, new Map([['x02_y03', bare]]));
    expect(bare.group.visible).toBe(true);
    f.dispose();
  });
  it('goes on past every edge of the grid for the free camera, edge to edge, and not on foot', async () => {
    const f = await up(), g = (f as unknown as { margin: THREE.Group }).margin;
    f.update(centre, 0, new Map()); expect(g.visible).toBe(false);
    f.update(centre, 5000, new Map()); expect(g.visible).toBe(true);
    const box = new THREE.Box3();
    for (const m of g.children as THREE.Mesh[]) {
      m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld), c = b.getCenter(new THREE.Vector3());
      const inside = c.x > GRID.xMin && c.x < GRID.xMin + GRID.cols * 800 && c.z < GRID.zMax && c.z > GRID.zMax - GRID.rows * 800;
      expect(inside).toBe(false);
      box.union(b);
    }
    expect(box.min.x).toBeLessThanOrEqual(GRID.xMin - 12_000);
    expect(box.max.z).toBeGreaterThanOrEqual(GRID.zMax + 12_000);
    f.dispose();
  });
  it('keeps its own material, with the cut-out, when the game puts the scene on paper', async () => {
    const scene = new THREE.Scene(), f = new FarField(scene, 'https://world.test/', { maxSharp: 2, camera });
    await waitFor(() => expect(f.builtCount).toBeGreaterThan(0));
    expect(new PaperMaterials({ map: null, normalMap: null } as never).sweep(scene)).toBe(0);
    f.dispose();
  });
  it('holds no more sharp blocks than it may, and drops the one seen longest ago', async () => {
    const f = await up(2);
    const sharp = () => (f as unknown as { blocks: { key: string; sharp?: unknown }[] }).blocks.filter((b) => b.sharp).map((b) => b.key);
    for (const x of [2000, 14_000, 30_000]) {
      const at = new THREE.Vector3(GRID.xMin + x, 0, centre.z);
      await waitFor(() => { f.update(at, 1000, new Map()); expect(sharp()).toContain(`${Math.floor(x / 4000)}_${Math.floor((GRID.rows * 800 - 13_600) / 4000)}`); expect(f.inflightCount).toBe(0); });
      expect(sharp().length).toBeLessThanOrEqual(2);
    }
    f.dispose();
  });
  it('asks again after the network was gone, only on retry', async () => {
    broken = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const f = new FarField(new THREE.Scene(), 'https://world.test/', { maxSharp: 2, camera });
    await waitFor(() => { expect(warn).toHaveBeenCalled(); expect(f.inflightCount).toBe(0); });
    const n = asked.length;
    f.update(centre, 1000, new Map());
    expect(asked).toHaveLength(n);
    broken = false;
    f.retry(); f.update(centre, 1000, new Map());
    await waitFor(() => expect(f.builtCount).toBeGreaterThan(0));
    f.dispose(); warn.mockRestore();
  });
});
