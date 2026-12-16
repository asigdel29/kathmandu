/** A stepped stone podium: squares (or rectangles) of stone growing outward toward the foot, each a paper tube with a paved lid. */
import * as THREE from 'three';
import { prism } from './common.ts';
import { rectRing, steppedSurfaceAt, type BaseLevel } from './geometry.ts';
import { pavingLid, stoneWall } from './prints.ts';
import type { KitContext } from './types.ts';

export interface PodiumSpec { levels: number; rise: number; grow?: number }

/** A built podium: its cards, the height the temple stands on, and the walk surface of its levels. */
export interface Podium {
  group: THREE.Group;
  /** Height of the top lid over the podium's foot, m: the temple stands here. */
  top: number;
  /** Walk surface in the podium's frame (its middle at the origin): the lid of the level under a point, null off the podium. */
  heightAt: (x: number, z: number) => number | null;
}

/** Levels from the bottom; the top one is `grow` m wider per side than the temple it carries. */
export function podium(o: KitContext, w: number, d: number, p: PodiumSpec): Podium {
  const group = new THREE.Group(); group.name = 'podium';
  const grow = p.grow ?? 1.4;
  const levels: BaseLevel[] = [];
  let y = 0;
  for (let i = 0; i < p.levels; i++) {
    const extra = (p.levels - i) * grow * 2;
    const g = prism({ ...o, seed: o.seed + 10 + i * 17 }, {
      ring: rectRing(w + extra, d + extra), h: p.rise, roof: 'flat', wall: (L) => stoneWall(L, p.rise, o.accents[1]), lid: () => pavingLid(o.accents[0]), seedOffset: 1,
    });
    g.position.y = y; g.name = `podium-${i}`; group.add(g); y += p.rise + o.thickness;
    levels.push({ halfW: (w + extra) / 2, halfD: (d + extra) / 2, top: y });
  }
  return { group, top: y, heightAt: (x, z) => steppedSurfaceAt(levels, x, z) };
}
