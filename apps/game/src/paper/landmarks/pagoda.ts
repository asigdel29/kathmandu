/**
 * `pagoda(plan, tiers, options)`: a Newari tiered temple. Every tier is a storey (a paper tube, `prismFold`, brick and carved timber
 * printed on its walls, struts and windows as prints) under a roof flat (an eave skirt and a stepped lid, kraft tile or matte gold),
 * the next storey standing on the top of the roof below; a gilt finial (two crossed planes) crowns the top. Built in metres, standing on y = 0
 * at the middle of its plan, front toward +z.
 */
import * as THREE from 'three';
import { crossCard } from '../lib/paperkit-3d.js';
import { countMeshes, prism } from './common.ts';
import { pagodaTiers, rectRing, scaleRing, vertexMean, type Pt, type TierPlan } from './geometry.ts';
import { podium, type PodiumSpec } from './podium.ts';
import { eaveWall, finialPrint, roofLid, stepWall, storeyWall, ppu } from './prints.ts';
import type { KitContext, Landmark } from './types.ts';

export interface PagodaOptions extends KitContext {
  /** Wall height of the lowest storey, m. */
  storeyHeight: number;
  taper?: number; shrink?: number; overhang?: number; gilt?: boolean; finial?: number; body?: 'brick' | 'timber';
  /** A stepped stone podium under the temple. */
  podium?: PodiumSpec;
}

/** A pagoda plan: a rectangle (w x d, m) or any convex ring in the hero's frame. */
export type PagodaPlan = Pt[] | { w: number; d: number };

const ringOf = (plan: PagodaPlan): Pt[] => (Array.isArray(plan) ? plan : rectRing(plan.w, plan.d));
const sizeOf = (ring: Pt[]): { w: number; d: number } => {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs) };
};

/** The gajur: a lotus base, a banded drum, tapering rings and a spike, as a half-width outline (x >= 0 mirrored). */
export function finialOutline(H: number, W: number): Pt[] {
  const half: Pt[] = [[W * 0.5, 0], [W * 0.5, H * 0.08], [W * 0.34, H * 0.14], [W * 0.3, H * 0.3], [W * 0.42, H * 0.36], [W * 0.26, H * 0.42], [W * 0.22, H * 0.58], [W * 0.3, H * 0.62], [W * 0.14, H * 0.7], [W * 0.1, H * 0.84], [0.04, H]];
  return [...half, ...half.slice().reverse().map(([x, y]) => [-x, y] as Pt)].filter((p, i, a) => i === 0 || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1]);
}

export function pagoda(plan: PagodaPlan, tiers: number, o: PagodaOptions): Landmark {
  const ring = ringOf(plan), { w, d } = sizeOf(ring);
  const taper = o.taper ?? 0.8, shrink = o.shrink ?? 0.9, overhang = o.overhang ?? 1.6, gilt = o.gilt ?? false;
  const plans: TierPlan[] = pagodaTiers(w, d, tiers, o.storeyHeight, taper, shrink, overhang);
  const group = new THREE.Group(); group.name = 'pagoda';
  const body = new THREE.Group(); body.name = 'pagoda-body';
  const roofFlats: THREE.Group[] = [];
  const centre = vertexMean(ring);
  const baseRing = ring.map(([x, z]) => [x - centre[0], z - centre[1]] as Pt);
  let storeys = 0;

  for (const t of plans) {
    const k = t.w / w;
    // the storey: a paper tube with Newari brick and carved timber on its walls (the lowest front has the door)
    const storey = prism({ ...o, seed: o.seed + t.index * 311 }, {
      ring: scaleRing(baseRing, k), h: t.storeyH, roof: 'none',
      wall: (L, i) => storeyWall({ L, h: t.storeyH, face: i % 2 ? 'side' : 'front', accents: t.index % 2 ? [o.accents[1], o.accents[0]] : o.accents, gilt, door: t.index === 0 && i === 0, timber: o.body === 'timber' }),
      seedOffset: 1,
    });
    storey.position.y = t.baseY; storey.name = `storey-${t.index}`; body.add(storey); storeys++;

    // the roof flat: an eave skirt wider than the storey, and a smaller stepped lid over it (kraft tile or gilt)
    const roofH = t.topY - t.roofY, skirtH = roofH * 0.5, stepH = roofH - skirtH;
    const eaveRing = scaleRing(baseRing, t.eaveW / w), stepRing = scaleRing(eaveRing, 0.74);
    const roof = new THREE.Group(); roof.name = `roof-flat-${t.index}`; roof.userData.kind = 'roof-flat'; roof.userData.tier = t.index;
    const skirt = prism({ ...o, seed: o.seed + t.index * 311 + 40 }, {
      ring: eaveRing, h: skirtH, roof: 'flat', wall: (L) => eaveWall(L, skirtH, gilt, o.accents[t.index % 2]!),
      lid: (W, D) => roofLid(W, D, gilt, W * 0.74, D * 0.74), seedOffset: 2,
    });
    const step = prism({ ...o, seed: o.seed + t.index * 311 + 80 }, {
      ring: stepRing, h: stepH, roof: 'flat', wall: (L) => stepWall(L, stepH, gilt),
      lid: (W, D) => roofLid(W, D, gilt, W * 0.45, D * 0.45), seedOffset: 3,
    });
    skirt.position.y = 0; step.position.y = skirtH + o.thickness;
    roof.add(skirt, step); roof.position.y = t.roofY;
    body.add(roof); roofFlats.push(roof);
  }

  // the finial: two crossed planes of matte printed gold on the top lid
  const top = plans[plans.length - 1]!, fH = o.finial ?? 3, fW = Math.max(0.9, fH * 0.34);
  const finial = crossCard(finialOutline(fH, fW), {
    paint: finialPrint(fW, fH, o.accents[0]), paper: o.paper, thickness: o.thickness, edgeWidth: o.thickness * 1.1, seed: o.seed + 900,
    pxPerUnit: ppu(fW, fH, 64), back: 'mirror', contact: null, folds: ['bottom'],
  }) as THREE.Group;
  finial.position.y = top.topY + o.thickness * 2; finial.name = 'finial'; finial.userData.noCollide = true; finial.rotation.y = 0.5;
  body.add(finial);
  let y0 = 0, heightAt: Landmark['heightAt'];
  if (o.podium) { const pd = podium(o, w, d, o.podium); group.add(pd.group); y0 = pd.top; heightAt = pd.heightAt; }
  body.position.y = y0; group.add(body);

  return {
    group, height: y0 + top.topY + fH, stats: { storeys, roofFlats: roofFlats.length, cards: countMeshes(group) },
    solids: [{ ring: scaleRing(baseRing, plans[0]!.w / w), height: y0 + top.topY }],
    ...(heightAt ? { heightAt } : {}),
  };
}
