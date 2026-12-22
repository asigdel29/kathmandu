/**
 * `stupa(radius, options)`: a lime-washed dome on its drum (the dome is a stack of parallel half-disc slices with one crossing
 * plane, `H.dome`), a gilded harmika (a paper box, flat lid) with the painted eyes printed on all four faces, the thirteen-step
 * spire as a stepped stack of gilt rings (paper tubes, one per step), a printed umbrella (two crossed planes) and a gilt
 * pinnacle. An optional stepped square plinth carries it. Built in metres, standing on y = 0 at the dome's axis, eyes toward +z.
 */
import * as THREE from 'three';
import { crossCard, makeCard } from '../lib/paperkit-3d.js';
import { countMeshes, prism } from './common.ts';
import { ngon, rectRing, steppedSurfaceAt, type BaseLevel, type Pt } from './geometry.ts';
import { finialOutline } from './pagoda.ts';
import { domeSlice, drumWall, flagStrip, giltLid, harmikaEyes, floorLid, plinthWall, ppu, ringWall, finialPrint, umbrellaPrint, washLid } from './prints.ts';
import type { KitContext, Landmark } from './types.ts';

export interface StupaOptions extends KitContext {
  domeHeight: number; harmika: number; spireHeight: number; spireSteps?: number; drumHeight?: number;
  plinth?: { halfWidth: number; levels: number; rise: number };
  lotus?: boolean; flags?: number;
}

/** Outline of a dome slice at depth d from the axis: the dome's section, standing on y = 0. */
export function domeSliceOutline(r: number, h: number, d: number, n = 20): Pt[] {
  const k = Math.sqrt(Math.max(0, 1 - (d / r) ** 2)), w = r * k, hh = h * k, pts: Pt[] = [];
  for (let s = 0; s <= n; s++) { const a = Math.PI * s / n; pts.push([-Math.cos(a) * w, Math.sin(a) * hh]); }
  return pts;
}

export function stupa(radius: number, o: StupaOptions): Landmark {
  const group = new THREE.Group(); group.name = 'stupa';
  const t = o.thickness, steps = o.spireSteps ?? 13, drumH = o.drumHeight ?? 1.2, slices = 13;
  let y = 0;

  // the plinth: stepped squares, whitewashed walls over a paved lid (the dome's own terrace)
  const levels = o.plinth ? o.plinth.levels : 0;
  /** The plinth squares as the walk reads them: the pilgrim's round is on their lids. */
  const squares: BaseLevel[] = [];
  for (let i = 0; i < levels; i++) {
    const hw = o.plinth!.halfWidth * (1 - i * 0.17), rise = o.plinth!.rise;
    const p = prism({ ...o, seed: o.seed + 10 + i * 17 }, {
      ring: rectRing(hw * 2, hw * 2), h: rise, roof: 'flat', wall: (L) => plinthWall(L, rise, o.accents[1]),
      lid: () => floorLid(o.accents[0]), seedOffset: 1,
    });
    p.position.y = y; p.name = `plinth-${i}`; group.add(p); y += rise + t;
    squares.push({ halfW: hw, halfD: hw, top: y });
  }

  // the drum under the dome: a sixteen-sided tube, niches printed
  if (drumH > 0.05) {
    const drum = prism({ ...o, seed: o.seed + 60 }, { ring: ngon(16, radius * 1.04), h: drumH, roof: 'flat', wall: (L) => drumWall(L, drumH, o.accents[1]), lid: () => washLid(), seedOffset: 2 });
    drum.position.y = y; drum.name = 'drum'; group.add(drum); y += drumH + t;
  }

  // the dome: parallel slices, the middle one a full cross with its crossing plane
  const dome = new THREE.Group(); dome.name = 'dome'; dome.position.y = y;
  const mid = Math.floor(slices / 2);
  for (let i = 0; i < slices; i++) {
    const d = (-1 + (2 * i + 1) / slices) * radius * 0.8, pts = domeSliceOutline(radius, o.domeHeight, d), k = Math.sqrt(1 - (d / radius) ** 2);
    const opts = {
      paint: domeSlice(radius, o.domeHeight, !!o.lotus, o.accents, k), paper: o.paper, thickness: t, edgeWidth: t * 1.1, seed: o.seed + 100 + i * 7,
      pxPerUnit: ppu(radius * 2, o.domeHeight, i === mid || i === mid + 1 ? 56 : 36), effects: Math.abs(i - mid) <= 2 ? 1 : 0, back: 'mirror' as const,
      contact: { amount: 0.1, height: o.domeHeight * 0.18, color: '#6b4524' },
    };
    const card = i === mid ? crossCard(pts, { ...opts, halves: 'both', angle: 90 }) as THREE.Group : makeCard(pts, opts);
    card.position.z = d; card.name = i === mid ? 'dome-cross' : `dome-slice-${i}`;
    dome.add(card);
  }
  group.add(dome);

  // the harmika: a gilded box with the eyes printed on every face, on a short plinth-neck
  const hm = o.harmika, hmH = hm * 0.9, domeTop = y + o.domeHeight;
  const harmika = prism({ ...o, seed: o.seed + 300 }, { ring: rectRing(hm, hm), h: hmH, roof: 'flat', wall: (L) => harmikaEyes(L, hmH, o.accents), lid: () => giltLid(), seedOffset: 3 });
  harmika.position.y = domeTop - hmH * 0.16; harmika.name = 'harmika'; group.add(harmika);
  let top = harmika.position.y + hmH + t;

  // the spire: thirteen gilt rings stepping in, each a paper tube
  const stepH = o.spireHeight / steps, r0 = hm * 0.44, r1 = hm * 0.2;
  const spire = new THREE.Group(); spire.name = 'spire'; spire.userData.steps = steps;
  for (let i = 0; i < steps; i++) {
    const r = r0 + (r1 - r0) * (i / Math.max(1, steps - 1));
    const ring = prism({ ...o, seed: o.seed + 400 + i * 13 }, { ring: ngon(8, r, Math.PI / 8), h: stepH * 0.86, roof: 'flat', wall: (L) => ringWall(L, stepH * 0.86, o.accents[i % 2]!), lid: () => giltLid(), seedOffset: 4, ppu: 64 });
    ring.position.y = top - harmika.position.y + i * stepH; spire.add(ring);
  }
  spire.position.y = harmika.position.y; group.add(spire);
  top = harmika.position.y + (top - harmika.position.y) + steps * stepH;

  // the umbrella (two crossed planes, printed) and the gilt pinnacle
  const uW = r1 * 4.2, uH = uW * 0.34;
  const umb: Pt[] = []; for (let s = 0; s <= 14; s++) { const a = Math.PI * s / 14; umb.push([-Math.cos(a) * uW / 2, Math.sin(a) * uH * 0.8]); }
  const umbrella = crossCard(umb, {
    paint: umbrellaPrint(uW, uH, o.accents[0]), paper: o.paper, thickness: t, edgeWidth: t * 1.1, seed: o.seed + 700, pxPerUnit: ppu(uW, uH, 72), back: 'mirror', contact: null,
  }) as THREE.Group;
  umbrella.position.y = top; umbrella.rotation.y = 0.45; umbrella.name = 'umbrella'; umbrella.userData.noCollide = true; group.add(umbrella);
  const pinH = Math.max(1.4, o.spireHeight * 0.3), pinW = Math.max(0.8, pinH * 0.3);
  const pin = crossCard(finialOutline(pinH, pinW), { paint: finialPrint(pinW, pinH, o.accents[1]), paper: o.paper, thickness: t, edgeWidth: t * 1.1, seed: o.seed + 710, pxPerUnit: ppu(pinW, pinH, 72), back: 'mirror', contact: null }) as THREE.Group;
  pin.position.y = top + uH * 0.78; pin.rotation.y = 0.45; pin.name = 'pinnacle'; pin.userData.noCollide = true; group.add(pin);
  const height = top + uH * 0.78 + pinH;

  // prayer flags: tissue lines strung from the spire down to poles at the terrace edge, each a few straight ribbons with a sag, fanned left and right of the camera axis
  const nFlags = o.flags ?? 0, flagGroup = new THREE.Group(); flagGroup.name = 'flags'; flagGroup.userData.noCollide = true;
  const reach = (o.plinth ? o.plinth.halfWidth * 0.85 : radius * 2), topY = top - stepH * 1.2, endY = Math.max(0.6, y * 0.5 + 0.6), fh = Math.max(0.4, o.spireHeight * 0.04), K = 4;
  for (let i = 0; i < nFlags; i++) {
    const side = i % 2 ? 1 : -1, phi = (((Math.floor(i / 2) + 0.5) / Math.max(1, nFlags / 2)) * 2 - 1) * 0.55;
    const px = side * reach * Math.cos(phi), pz = reach * Math.sin(phi), sag = 0.06 * Math.hypot(px, pz, topY - endY);
    const at = (j: number): [number, number, number] => { const u = j / K; return [px * u, topY + (endY - topY) * u - sag * Math.sin(Math.PI * u), pz * u]; };
    for (let j = 0; j < K; j++) {
      const a = at(j), b = at(j + 1), dx = b[0] - a[0], dz = b[2] - a[2], dy = b[1] - a[1], run = Math.hypot(dx, dz), L = Math.hypot(run, dy);
      const ribbon = makeCard([[0, 0], [L, 0], [L, fh], [0, fh]], { paint: flagStrip(L, fh), paper: o.paper, thickness: t * 0.5, edgeWidth: t * 0.6, seed: o.seed + 800 + i * 7 + j, pxPerUnit: ppu(L, fh, 24), effects: 0, back: 'mirror', contact: null, folds: [] });
      const pivot = new THREE.Group();
      pivot.position.set(a[0], a[1] - fh * 0.5, a[2]);
      pivot.rotation.set(0, Math.atan2(-dz, dx), Math.atan2(dy, run));
      pivot.add(ribbon); flagGroup.add(pivot);
    }
  }
  if (nFlags) group.add(flagGroup);

  return { group, height, stats: { dome: 1, slices, harmikaFaces: 4, spireSteps: steps, plinthLevels: levels, cards: countMeshes(group) }, solids: [{ ring: ngon(14, radius * 0.96), height: Math.max(domeTop, harmika.position.y + hmH) }], ...(levels > 0 ? { heightAt: (x: number, z: number) => steppedSurfaceAt(squares, x, z) } : {}) };
}
