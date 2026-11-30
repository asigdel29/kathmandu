/**
 * Test helpers: a canvas for Node (the prints are drawn with the browser's 2D canvas API) and a synthetic tile of
 * buildings in the same layout as the pipeline's buildings.glb (walls and roofs as two meshes with `uv` in metres,
 * `_style`, one quad per wall edge, a flat lid per building).
 */
import { createCanvas, DOMMatrix, Path2D } from '@napi-rs/canvas';
import * as THREE from 'three';

export function installCanvas(): void {
  const g = globalThis as Record<string, unknown>;
  g.OffscreenCanvas = class { constructor(w: number, h: number) { return createCanvas(w, h) as unknown as object; } };
  g.Path2D ??= Path2D;
  g.DOMMatrix ??= DOMMatrix;
}

export interface SyntheticBuilding { x: number; z: number; w: number; d: number; levels: number; style: number }

/** Boxes on a flat page: walls (one quad per edge, normals outward) and roofs (one lid each), like extrudeBuilding. */
export function syntheticTile(buildings: SyntheticBuilding[]): THREE.Mesh[] {
  const wp: number[] = [], wn: number[] = [], wuv: number[] = [], ws: number[] = [], wi: number[] = [];
  const rp: number[] = [], rn: number[] = [], ruv: number[] = [], rs: number[] = [], ri: number[] = [];
  for (const b of buildings) {
    const H = b.levels * 3.1 + 0.6, y0 = 0;
    const ring: [number, number][] = [[b.x, b.z], [b.x + b.w, b.z], [b.x + b.w, b.z + b.d], [b.x, b.z + b.d]]; // clockwise seen from +y: outward normals below
    let u = 0;
    for (let i = 0; i < 4; i++) {
      const p = ring[i]!, q = ring[(i + 1) % 4]!, dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
      const n = [dz / len, 0, -dx / len] as const, base = wp.length / 3;
      for (const [x, y, z, uu, vv] of [[p[0], y0, p[1], u, 0], [p[0], y0 + H, p[1], u, H], [q[0], y0 + H, q[1], u + len, H], [q[0], y0, q[1], u + len, 0]] as const) {
        wp.push(x, y, z); wn.push(n[0], n[1], n[2]); wuv.push(uu, vv); ws.push(b.style);
      }
      wi.push(base, base + 1, base + 2, base, base + 2, base + 3);
      u += len;
    }
    const rbase = rp.length / 3;
    for (const [x, z] of ring) { rp.push(x, y0 + H, z); rn.push(0, 1, 0); ruv.push(x, z); rs.push(b.style); }
    ri.push(rbase, rbase + 2, rbase + 1, rbase, rbase + 3, rbase + 2);
  }
  const mk = (p: number[], n: number[], uv: number[], s: number[], idx: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('_style', new THREE.BufferAttribute(new Float32Array(s), 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g);
    m.updateMatrixWorld(true);
    return m;
  };
  return [mk(wp, wn, wuv, ws, wi), mk(rp, rn, ruv, rs, ri)];
}
