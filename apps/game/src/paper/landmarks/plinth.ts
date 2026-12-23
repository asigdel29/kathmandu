/**
 * `plinth(steps)`: a stair of thin treads on stepped stringers that the hero can climb (rise <= 1/8 of the 1.7 m hero). Each step is a
 * riser card (standing, toward the foot) under a tread card (lying), between two stringers cut to the stepped profile; an optional
 * parapet rises along both flanks. Local frame: the foot at z = 0, climbing toward -z, centred on x = 0; `headingDeg` turns it
 * (0 = north, 90 = east). `heightAt` is its walk surface.
 */
import * as THREE from 'three';
import { makeCard } from '../lib/paperkit-3d.js';
import { countMeshes } from './common.ts';
import { stairHeightAt, type Pt } from './geometry.ts';
import { ppu, stoneWall, treadTop } from './prints.ts';
import type { KitContext, Landmark } from './types.ts';

export interface PlinthOptions extends KitContext {
  width: number; run?: number; rise?: number; headingDeg?: number; parapet?: number;
}

/** The hero is 1.7 m tall: a rise over an eighth of that is a wall, not a step. */
export const MAX_RISE_M = 1.7 / 8;

export function plinth(steps: number, o: PlinthOptions): Landmark {
  const run = o.run ?? 0.9, rise = Math.min(o.rise ?? 0.17, MAX_RISE_M), w = o.width, t = o.thickness, par = o.parapet ?? 0;
  const group = new THREE.Group(); group.name = 'plinth';
  const body = new THREE.Group(); body.rotation.y = -((o.headingDeg ?? 0) * Math.PI) / 180; group.add(body);
  const lo = { paper: o.paper, thickness: t, edgeWidth: t * 1.1, back: 'mirror' as const, contact: null, effects: 0 };

  for (let i = 0; i < steps; i++) {
    const y0 = i * rise, z0 = -i * run;
    // the riser faces the foot; the tread lies on top of it, a hair proud so the lit edge shows
    const riser = makeCard([[-w / 2, 0], [w / 2, 0], [w / 2, rise], [-w / 2, rise]], { ...lo, paint: stoneWall(w, rise, null), seed: o.seed + i * 3, pxPerUnit: ppu(w, rise, 24), folds: ['bottom', 'top'] });
    riser.position.set(0, y0, z0 - t / 2);
    const tread = makeCard([[-w / 2, 0], [w / 2, 0], [w / 2, run], [-w / 2, run]], { ...lo, paint: treadTop(i % 5 === 4 ? o.accents[0] : null), seed: o.seed + i * 3 + 1, pxPerUnit: ppu(w, run, 28), folds: ['bottom'] });
    tread.rotation.x = -Math.PI / 2; tread.position.set(0, y0 + rise - t / 2, z0);
    riser.userData.riser = true; tread.userData.tread = true; // named for the tests and tools that measure a stair
    body.add(riser, tread);
  }

  // the stringers: two stepped side cards (a stone cheek wall), both facing +x so one is seen from outside, the other from inside
  const L = steps * run, H = steps * rise, SKIRT = 2.5, side: Pt[] = [[0, -SKIRT], [L, -SKIRT]];
  for (let i = steps - 1; i >= 0; i--) side.push([(i + 1) * run, (i + 1) * rise + par], [i * run, (i + 1) * rise + par]);
  const cheek = (sx: number) => {
    const c = makeCard(side, { ...lo, paint: stoneWall(L, Math.max(rise * 2, H * 0.3), o.accents[1]), seed: o.seed + 500 + sx, pxPerUnit: ppu(L, H + SKIRT, 24), folds: [] });
    c.rotation.y = Math.PI / 2; c.position.set(sx * (w / 2 + t / 2), 0, 0);
    body.add(c);
  };
  cheek(-1); cheek(1);

  return {
    group, height: H + par, stats: { steps, treads: steps, risers: steps, cards: countMeshes(group), rise },
    heightAt: (x, z) => {
      const a = -((o.headingDeg ?? 0) * Math.PI) / 180, c = Math.cos(-a), s = Math.sin(-a);
      return stairHeightAt(steps, w, run, rise, x * c + z * s, -x * s + z * c);
    },
    solids: [],
  };
}
