import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { lod1Meshes } from '../../../../packages/pipeline/src/build/lod1.ts';
import { writeGlb } from '../../../../packages/pipeline/src/gltf/write.ts';
import { deriveLod1Attributes, stylesOf } from './lod1.ts';
import { tileGltfLoader } from './tileGltf.ts';

async function variant(): Promise<THREE.Mesh[]> {
  const m = lod1Meshes([{ rings: [[[100, 200], [120, 200], [120, 212], [100, 212], [100, 200]]], baseY: 3, height: 9, style: 2, roof: 'flat', grade: 0 }]);
  const path = join(mkdtempSync(join(tmpdir(), 'lod1-')), 'buildings.glb');
  await writeGlb(path, [
    { name: 'walls', data: m.walls, baseColor: [1, 1, 1, 1], withStyle: true, withUv: false, withGrade: false },
    { name: 'roofs', data: m.roofs, baseColor: [1, 1, 1, 1], withStyle: true, withUv: false, withGrade: false },
  ], { positionBits: 12 });
  const bytes = readFileSync(path);
  const scene = (await tileGltfLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')).scene;
  scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.userData.layer = (o.material as THREE.Material).name; meshes.push(o); } });
  return meshes;
}

it('reads a variant the pipeline wrote: position, normal and style only, in metres', async () => {
  const meshes = await variant();
  expect(meshes.map((m) => m.userData.layer)).toEqual(['walls', 'roofs']);
  for (const m of meshes) {
    expect(Object.keys(m.geometry.attributes).sort()).toEqual(['_style', 'normal', 'position']);
    expect(stylesOf(m)).toEqual(new Set([2]));
  }
  const box = new THREE.Box3().setFromObject(meshes[0]!);
  expect(box.min.x).toBeCloseTo(100, 0); expect(box.max.x).toBeCloseTo(120, 0);
  expect(box.min.y).toBeCloseTo(3, 0); expect(box.max.y).toBeCloseTo(12, 0);
});

it('derives what the materials read: lid UVs are tile-local x and z, wall UVs run along the facade and up, and a lid stands', async () => {
  const [walls, roofs] = await variant();
  deriveLod1Attributes([walls!, roofs!]);
  const ru = roofs!.geometry.getAttribute('uv');
  const rp = roofs!.geometry.getAttribute('position');
  for (let i = 0; i < ru.count; i++) {
    const w = new THREE.Vector3().fromBufferAttribute(rp, i).applyMatrix4(roofs!.matrixWorld);
    expect(ru.getX(i)).toBeCloseTo(w.x, 3); expect(ru.getY(i)).toBeCloseTo(w.z, 3);
  }
  const wu = walls!.geometry.getAttribute('uv'), wp = walls!.geometry.getAttribute('position');
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < wu.count; i++) {
    const w = new THREE.Vector3().fromBufferAttribute(wp, i).applyMatrix4(walls!.matrixWorld);
    expect(wu.getY(i)).toBeCloseTo(w.y, 3);
    low = Math.min(low, wu.getY(i)); high = Math.max(high, wu.getY(i));
  }
  expect(high - low).toBeCloseTo(9, 0);
  // the two ends of one wall edge are as far apart along u as the wall is long
  const dx = Math.abs(wu.getX(0) - wu.getX(3));
  expect([12, 20].some((len) => Math.abs(dx - len) < 0.5)).toBe(true);
  const bld = roofs!.geometry.getAttribute('_bld'), bhg = roofs!.geometry.getAttribute('_bhg');
  expect([bld.getZ(0), bld.getW(0)]).toEqual([-1e9, 1e9]);
  expect(bhg.getW(0)).toBe(0.5);
  expect(walls!.geometry.getAttribute('_bld')).toBeUndefined();
  // deriving twice changes nothing
  deriveLod1Attributes([walls!, roofs!]);
  expect(roofs!.geometry.getAttribute('uv')).toBe(ru);
});
