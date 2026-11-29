/** Helpers shared by the landmark builders. */
import * as THREE from 'three';
import { prismFold } from '../lib/paperkit-3d.js';
import { ppu } from './prints.ts';
import { prismRing, type Pt } from './geometry.ts';
import type { KitContext, Paint } from './types.ts';

/** Lengths of the walls of a ring wound for `prismFold` (the first is the front wall). */
export function wallLengths(ring: readonly Pt[]): number[] {
  return ring.map((p, i) => { const q = ring[(i + 1) % ring.length]!; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
}

export interface PrismSpec {
  ring: readonly Pt[]; h: number; roof?: 'flat' | 'none' | 'pyramid'; roofH?: number; seedOffset?: number;
  /** A painter for the wall of a given length (called once per wall), and one for the lid given the plan's bounding size. */
  wall: (L: number, i: number) => Paint;
  lid?: (W: number, D: number) => Paint;
  /** Print detail in px per metre (default from the wall size). */
  ppu?: number; effects?: number;
}

/** A paper tube on any plan with a lid: `prismFold` on the ring wound the way it wants, centred on its own middle, with a painter per wall. */
export function prism(ctx: KitContext, s: PrismSpec): THREE.Group {
  const ring = prismRing(s.ring), lens = wallLengths(ring);
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const W = Math.max(...xs) - Math.min(...xs), D = Math.max(...zs) - Math.min(...zs);
  const g = prismFold(ring.map((p) => [p[0], p[1]] as Pt), {
    h: s.h, roof: s.roof ?? 'flat', roofH: s.roofH, paper: ctx.paper, seed: ctx.seed + (s.seedOffset ?? 0), thickness: ctx.thickness, edgeWidth: ctx.thickness * 1.1, center: true,
    paints: { wall: lens.map((L, i) => s.wall(L, i)), ...(s.lid ? { roof: s.lid(W, D) } : {}) },
    print: { pxPerUnit: s.ppu ?? ppu(Math.max(...lens), s.h), effects: s.effects ?? 1 },
  });
  g.userData.plan = { W, D };
  return g;
}

/** Count the cards (meshes) under a group. */
export function countMeshes(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
  return n;
}
