import { writeFileSync } from 'node:fs';
import { Document, Logger, NodeIO, Primitive } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import type { MeshData } from './mesh.ts';

export interface PrimSpec { name: string; data: MeshData; baseColor: [number, number, number, number]; roughness?: number; metallic?: number; withStyle?: boolean; withColor?: boolean;
  /** Leave out `TEXCOORD_0` / `_GRADE` (the LOD-1 variant carries neither: the game derives the UVs it needs). Both default to written. */
  withUv?: boolean; withGrade?: boolean }

/** UV precision, in metres: u and v are lengths (along a facade, up a wall), so a 1.5 cm lattice is invisible and lets meshopt pack the floats. */
export const UV_STEP_M = 1 / 64;

/** Rounds metre-valued UVs to UV_STEP_M. UVs inside [0, 1] are left to the 12-bit quantisation. */
export function snapUv(uv: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  let big = false;
  for (let i = 0; i < uv.length; i++) if (Math.abs(uv[i]!) > 1) { big = true; break; }
  if (!big) return uv;
  const out = new Float32Array(uv.length);
  for (let i = 0; i < uv.length; i++) out[i] = Math.round(uv[i]! / UV_STEP_M) * UV_STEP_M;
  return out;
}

export async function writeGlb(path: string, prims: PrimSpec[], opts: { positionBits?: number } = {}): Promise<{ bytes: number; triangles: number }> {
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.ERROR));
  const buffer = doc.createBuffer();
  const node = doc.createNode('tile');
  doc.createScene('scene').addChild(node);
  const live = prims.filter((p) => p.data.indices.length > 0);
  // glTF meshes need at least one primitive: an empty layer is written as a scene with a bare node.
  const mesh = live.length ? doc.createMesh('mesh') : null;
  if (mesh) node.setMesh(mesh);
  let triangles = 0;
  for (const p of live) {
    const acc = (arr: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, type: 'VEC3' | 'VEC2' | 'SCALAR') => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const prim = doc.createPrimitive().setMode(Primitive.Mode.TRIANGLES!).setName(p.name)
      .setAttribute('POSITION', acc(p.data.positions, 'VEC3'))
      .setAttribute('NORMAL', acc(p.data.normals, 'VEC3'))
      .setIndices(acc(p.data.indices, 'SCALAR'));
    if (p.withUv !== false) prim.setAttribute('TEXCOORD_0', acc(snapUv(p.data.uvs), 'VEC2'));
    if (p.withStyle) {
      prim.setAttribute('_STYLE', acc(p.data.styles, 'SCALAR'));
      // One byte per vertex: the building's grade index (BUILDING_GRADES).
      if (p.withGrade !== false) prim.setAttribute('_GRADE', doc.createAccessor().setType('SCALAR').setArray(p.data.grades).setBuffer(buffer));
    }
    if (p.withColor && p.data.colors) prim.setAttribute('COLOR_0', acc(p.data.colors, 'VEC3'));
    prim.setMaterial(doc.createMaterial(p.name).setBaseColorFactor(p.baseColor).setRoughnessFactor(p.roughness ?? 0.85).setMetallicFactor(p.metallic ?? 0));
    mesh!.addPrimitive(prim);
    triangles += p.data.indices.length / 3;
  }
  await doc.transform(quantize({ quantizePosition: opts.positionBits ?? 14, quantizeNormal: 10, quantizeTexcoord: 12, pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/ }));
  // Positions are Int16 and normals 10-bit Int16 now. The writer packs the vertex and index streams with meshopt (EXT_meshopt_compression, required by the file);
  // its FILTER method stores normals as 8-bit octahedral vectors. Vertices are not reordered: the runtime and the tests rely on the order the builder wrote.
  await MeshoptEncoder.ready;
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  // The writer must know both extensions or they are dropped.
  const glb = await new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).writeBinary(doc);
  writeFileSync(path, glb);
  return { bytes: glb.byteLength, triangles };
}
