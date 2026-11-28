/** A stepped stone podium: squares (or rectangles) of stone growing outward toward the foot, each a paper tube with a paved lid. */
import * as THREE from 'three';
import { prism } from './common.ts';
import { rectRing } from './geometry.ts';
import { pavingLid, stoneWall } from './prints.ts';
import type { KitContext } from './types.ts';

export interface PodiumSpec { levels: number; rise: number; grow?: number }

/** Levels from the bottom; the top one is `grow` m wider per side than the temple it carries. Returns the group and its top height. */
export function podium(o: KitContext, w: number, d: number, p: PodiumSpec): { group: THREE.Group; top: number } {
  const group = new THREE.Group(); group.name = 'podium';
  const grow = p.grow ?? 1.4;
  let y = 0;
  for (let i = 0; i < p.levels; i++) {
    const extra = (p.levels - i) * grow * 2;
    const g = prism({ ...o, seed: o.seed + 10 + i * 17 }, {
      ring: rectRing(w + extra, d + extra), h: p.rise, roof: 'flat', wall: (L) => stoneWall(L, p.rise, o.accents[1]), lid: () => pavingLid(o.accents[0]), seedOffset: 1,
    });
    g.position.y = y; g.name = `podium-${i}`; group.add(g); y += p.rise + o.thickness;
  }
  return { group, top: y };
}
