/**
 * Ensemble helpers for a square or a temple court: a plinth, a pagoda or shikhara, guardian lions as cards and a column with a gilt figure.
 * Each piece is placed in the hero's frame (x east, z south) with a yaw (degrees clockwise from above, 0 = its front toward +z).
 */
import * as THREE from 'three';
import { crossCard } from '../lib/paperkit-3d.js';
import { countMeshes } from './common.ts';
import { figurePrint, columnPrint, lionPrint, ppu } from './prints.ts';
import type { KitContext, Landmark } from './types.ts';
import type { Pt } from './geometry.ts';

/** A seated guardian lion in profile, authored 1.25 m high: chunky haunch, chest, a round mane and head. A card facing the camera. */
const LION: Pt[] = [[-0.35, 0], [0.37, 0], [0.37, 0.22], [0.29, 0.4], [0.41, 0.62], [0.45, 0.9], [0.33, 1.18], [0.07, 1.24], [-0.17, 1.1], [-0.25, 0.86], [-0.37, 0.62], [-0.45, 0.34]];
export function lion(o: KitContext, height = 1.6): Landmark {
  const s = height / 1.25;
  // two planes slotted at 90 deg: a profile card alone is a knife-thin sliver from the front, and the camera turns with the player
  const card = crossCard(LION, {
    paint: lionPrint(), paper: o.paper, thickness: o.thickness / s, edgeWidth: o.thickness * 1.1 / s, seed: o.seed, pxPerUnit: ppu(1, 1.25, 80 * s), back: 'mirror',
    contact: { amount: 0.12, height: 0.35, color: '#6b4524' },
  });
  card.scale.setScalar(s);
  const group = new THREE.Group(); group.name = 'lion'; group.add(card);
  return { group, height, stats: { cards: 2 } };
}

/** The kneeling gilt figure, authored 1 m high, in profile. */
const FIGURE: Pt[] = [[-0.5, 0], [0.5, 0], [0.45, 0.45], [0.3, 0.62], [0.32, 0.9], [0.12, 1.0], [-0.12, 1.0], [-0.22, 0.85], [-0.2, 0.62], [-0.45, 0.45]];

/** A tall stone column (two crossed planes) with a kneeling gilt figure on top. */
export function column(o: KitContext, height = 8, gilt = true): Landmark {
  const W = Math.max(0.5, height * 0.05);
  const shaft: Pt[] = [[-W, 0], [W, 0], [W * 0.78, height * 0.7], [W * 1.1, height * 0.72], [W * 1.1, height * 0.76], [-W * 1.1, height * 0.76], [-W * 1.1, height * 0.72], [-W * 0.78, height * 0.7]];
  const group = new THREE.Group(); group.name = 'column';
  group.add(crossCard(shaft, { paint: columnPrint(W, height), paper: o.paper, thickness: o.thickness, edgeWidth: o.thickness * 1.1, seed: o.seed, pxPerUnit: ppu(W * 2, height, 40), back: 'mirror', contact: null }));
  let total = height * 0.76;
  if (gilt) {
    const fh = height * 0.2, s = fh;
    const fig = crossCard(FIGURE, { paint: figurePrint(), paper: o.paper, thickness: o.thickness / s, edgeWidth: o.thickness / s, seed: o.seed + 1, pxPerUnit: ppu(1, 1, 90 * s), back: 'mirror', contact: null });
    fig.scale.setScalar(s); fig.position.y = height * 0.76; group.add(fig); total += fh;
  }
  return { group, height: total, stats: { cards: countMeshes(group) }, solids: [] };
}
