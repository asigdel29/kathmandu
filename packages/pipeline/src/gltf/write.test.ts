import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MeshBuilder } from './mesh.ts';
import { readGlb } from './io.ts';
import { snapUv, UV_STEP_M, writeGlb } from './write.ts';

function sample() {
  const m = new MeshBuilder();
  for (let i = 0; i < 40; i++) {
    const x = i * 3;
    m.pushTriUp([x, 0, 0], [x + 2, 0, 0], [x, 0, 2], 0);
    m.pushTriUp([x + 2, 0, 2], [x + 2, 0, 0], [x, 0, 2], 0);
  }
  return m.finish();
}

const jsonOf = (path: string) => {
  const b = readFileSync(path);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { extensionsUsed: string[]; extensionsRequired?: string[]; accessors: { componentType: number }[]; bufferViews: { extensions?: Record<string, unknown> }[] };
};

it('writes meshopt-compressed, quantised geometry that reads back whole', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'glb-'));
  const path = join(dir, 'x.glb');
  const data = sample();
  const out = await writeGlb(path, [{ name: 'walls', data, baseColor: [1, 1, 1, 1] }]);
  expect(out.triangles).toBe(80);
  const j = jsonOf(path);
  expect(j.extensionsUsed).toEqual(expect.arrayContaining(['KHR_mesh_quantization', 'EXT_meshopt_compression']));
  expect(j.extensionsRequired).toEqual(expect.arrayContaining(['EXT_meshopt_compression']));
  expect(j.bufferViews.some((v) => v.extensions?.EXT_meshopt_compression)).toBe(true);
  const doc = await readGlb(path);
  const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  expect(prim.getAttribute('POSITION')!.getComponentType()).toBe(5122); // INT16
  expect(prim.getAttribute('POSITION')!.getCount()).toBe(data.positions.length / 3);
  expect(prim.getIndices()!.getCount()).toBe(data.indices.length);
});

it('snaps metre-valued UVs to a 1.5 cm lattice and leaves 0..1 UVs to the quantiser', () => {
  const metres = new Float32Array([0.001, 12.3456, 100.0049, 3.7]);
  const snapped = snapUv(metres);
  for (let i = 0; i < metres.length; i++) {
    expect(Math.abs(snapped[i]! - metres[i]!)).toBeLessThanOrEqual(UV_STEP_M / 2 + 1e-6);
    expect(snapped[i]! * 64).toBe(Math.round(snapped[i]! * 64));
  }
  const unit = new Float32Array([0.1234, 0.5, 1]);
  expect(snapUv(unit)).toBe(unit);
});
