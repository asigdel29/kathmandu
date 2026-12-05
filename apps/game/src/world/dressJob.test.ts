import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bakeTile } from '../paper/buildings/bake.ts';
import { addMeshWalls } from '../physics/meshWalls.ts';
import { WallBuilder, WallGrid } from '../physics/walls.ts';
import { dressBuffers, dressRequest, requestBuffers, runDress } from './dressJob.ts';

/** One house the way buildings.glb has it: a walls mesh and a roofs mesh, with a style per vertex, at tile coordinates (40, 0, 60). */
function house(): THREE.Mesh[] {
  const wallsGeo = new THREE.BoxGeometry(10, 6, 8).translate(40, 3, 60);
  wallsGeo.setAttribute('_style', new THREE.BufferAttribute(new Float32Array(wallsGeo.getAttribute('position').count).fill(1), 1));
  const roofGeo = new THREE.PlaneGeometry(10, 8).rotateX(-Math.PI / 2).translate(40, 6, 60);
  roofGeo.setAttribute('_style', new THREE.BufferAttribute(new Float32Array(roofGeo.getAttribute('position').count).fill(1), 1));
  const walls = new THREE.Mesh(wallsGeo), roofs = new THREE.Mesh(roofGeo);
  for (const m of [walls, roofs]) m.updateMatrixWorld(true);
  return [walls, roofs];
}

const ORIGIN = { x: 1600, z: -800 };

describe('the tile dressing job', () => {
  it('finds the same buildings and attributes as dressing on the spot', () => {
    const meshes = house();
    const direct = bakeTile(meshes, ORIGIN.x, ORIGIN.z)!;
    const job = runDress(dressRequest(meshes, ORIGIN, undefined, false));
    expect(job.bake!.grouping.groups).toEqual(direct.grouping.groups);
    expect([...job.bake!.variants]).toEqual([...direct.variants]);
    // the attributes bakeTile put on the walls are the ones the job made for them
    const bld = direct.walls!.geometry.getAttribute('_bld').array as Float32Array;
    expect([...job.bake!.walls!.bld]).toEqual([...bld]);
    expect(job.outline).toBeUndefined();
  });

  it('works out the walls as the loader did, and cuts the streets through them', () => {
    const meshes = house();
    const street = [ORIGIN.x + 20, ORIGIN.z + 60, ORIGIN.x + 60, ORIGIN.z + 60]; // along z = 60, through the house
    const job = runDress(dressRequest(meshes, ORIGIN, { streets: street }, false));
    // the old way: every mesh at its world matrix, then the lanes taken out
    const b = new WallBuilder();
    const world = new THREE.Group(); world.position.set(ORIGIN.x, 0, ORIGIN.z);
    for (const m of meshes) world.add(m);
    world.updateMatrixWorld(true);
    for (const m of meshes) addMeshWalls(b, m);
    const outline = b.grid(), kept = outline.without(street);
    expect(job.outline!.segs.length).toBe(outline.segs.length);
    expect([...job.outline!.segs]).toEqual([...outline.segs]);
    expect(kept.count).toBeLessThan(outline.count);
    expect([...job.kept!.segs]).toEqual([...kept.segs]);
    // a grid rebuilt from the job's index answers as one built from the segments
    const rebuilt = new WallGrid(job.kept!.segs, new WallGrid(job.outline!.segs, undefined, job.outline!.parts), job.kept!.parts);
    for (const [x, z] of [[ORIGIN.x + 40, ORIGIN.z + 60], [ORIGIN.x + 34.5, ORIGIN.z + 52], [ORIGIN.x + 10, ORIGIN.z + 10], [ORIGIN.x + 44.9, ORIGIN.z + 63.9]]) {
      expect(rebuilt.clear(x!, z!, 0.6, 0, 3), `clear ${x},${z}`).toBe(kept.clear(x!, z!, 0.6, 0, 3));
      expect(rebuilt.inside(x!, z!, 0, 3), `inside ${x},${z}`).toBe(kept.inside(x!, z!, 0, 3));
    }
    // no street crossed the walls: the outline stands and no second grid is made
    const open = runDress(dressRequest(meshes, ORIGIN, { streets: [] }, false));
    expect(open.kept).toBeUndefined();
  });

  it('hands a worker arrays of its own and takes its results as buffers', () => {
    const meshes = house();
    const req = dressRequest(meshes, ORIGIN, { streets: [] }, true);
    const pos = meshes[0]!.geometry.getAttribute('position').array;
    expect(req.meshes[0]!.position.array).not.toBe(pos);
    expect([...req.meshes[0]!.position.array]).toEqual([...pos]);
    expect(new Set(requestBuffers(req)).size).toBe(requestBuffers(req).length);
    const res = runDress(req);
    expect(dressBuffers(res).length).toBeGreaterThan(4);
  });
});
