/**
 * Standing water on a hero site (`site.water`): one level sheet on the water's outline, printed as the page prints its
 * rivers (a grey-green wash, paler shallows along the edge, ripple marks), and a shore band round the edge from the water
 * down into the ground, so the sheet never shows a lit gap where the bank under it falls away.
 *
 * The sheet only lies flat: the ground under it is cut to just under the water by the game (world/heroWater.ts), which
 * also prints no contour card on the water, so the terrain does not show through. The sheet is no walk surface and no
 * solid: the hero wades on the cut ground.
 */
import * as THREE from 'three';
import { paperMaterial } from '../lib/paperkit-3d.js';
import { rng } from '../lib/paperkit-2d.js';
import { PALETTE } from '../palette.ts';
import { printedCanvas, printSig } from '../prints/replay.ts';
import { cleanRing, ringBounds, type Pt } from './geometry.ts';
import { INK } from './prints.ts';
import { terrace } from './site.ts';
import type { KitContext, Landmark, Paint } from './types.ts';

/** How far the shore band reaches under the water surface, m (the game cuts the ground WATER_BED_M, 0.5 m, under it). */
export const WATER_SHORE_M = 1.2;

const lerpHex = (a: string, b: string, t: number): string => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

/** The water print on the outline's bounds: the wash, the shallows along the edge, the ripples. */
function waterPrint(r: readonly Pt[], o: KitContext, ppm: number, b: ReturnType<typeof ringBounds>, cw: number, ch: number): HTMLCanvasElement {
  const key = `water:${printSig(r, { seed: o.seed, pxPerUnit: ppm })}`;
  const px = (x: number) => (x - b.x0) * ppm, pz = (z: number) => (z - b.z0) * ppm;
  return printedCanvas(key, cw, ch, (cv) => {
    const g = (cv as HTMLCanvasElement).getContext('2d')!, rnd = rng(o.seed + 7100);
    const path = () => { g.beginPath(); r.forEach(([x, z], i) => (i ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z)))); g.closePath(); };
    g.fillStyle = PALETTE.water; g.fillRect(0, 0, cw, ch);
    g.save(); path(); g.clip();
    // the wash: soft darker and paler drifts
    const W = cw / ppm, D = ch / ppm;
    for (let i = 0; i < Math.round(W * D / 120) + 4; i++) {
      g.fillStyle = lerpHex(PALETTE.water, rnd() < 0.5 ? '#5E6A58' : '#98A08A', 0.25 + rnd() * 0.2);
      g.globalAlpha = 0.35; g.beginPath(); g.ellipse(rnd() * cw, rnd() * ch, (4 + rnd() * 10) * ppm, (1.5 + rnd() * 3) * ppm, 0, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // the shallows: two pale bands inside the edge
    path(); g.strokeStyle = lerpHex(PALETTE.water, INK.stoneLit, 0.35); g.lineWidth = 2.4 * ppm; g.lineJoin = 'round'; g.stroke();
    path(); g.strokeStyle = lerpHex(PALETTE.water, INK.stoneLit, 0.6); g.lineWidth = 0.9 * ppm; g.stroke();
    // ripple marks: short pale dashes, all one way (a breeze down the valley)
    g.strokeStyle = 'rgba(236,226,204,0.55)'; g.lineWidth = Math.max(1, 0.12 * ppm); g.lineCap = 'round';
    for (let i = 0; i < Math.round(W * D / 40); i++) { const x = rnd() * cw, z = rnd() * ch, L = (1.2 + rnd() * 1.6) * ppm; g.beginPath(); g.moveTo(x, z); g.lineTo(x + L, z + L * 0.18); g.stroke(); }
    g.restore();
  }) as HTMLCanvasElement;
}

/** The shore band print: wet earth under the waterline, a pale line where the water meets it. */
function shorePrint(o: KitContext): HTMLCanvasElement {
  return printedCanvas(`water-shore:${o.seed}`, 64, 32, (cv) => {
    const g = (cv as HTMLCanvasElement).getContext('2d')!;
    g.fillStyle = INK.stoneDark; g.fillRect(0, 0, 64, 32);
    g.fillStyle = lerpHex(INK.stoneDark, '#5E5440', 0.6); g.fillRect(0, 6, 64, 26);
    g.fillStyle = INK.stoneLit; g.fillRect(0, 0, 64, 3);
  }) as HTMLCanvasElement;
}

/** An island's top seen from above: a planted mound (dark crowns over grass), a few marigold petals. */
function islandLid(accent: string): Paint {
  return (P) => {
    P.fill(lerpHex(INK.moss, '#7E8E58', 0.4));
    const { x0, y0, x1, y1 } = P.box, R = Math.max(0.6, Math.min(2.4, Math.min(P.box.w, P.box.h) / 6));
    P.layer((g) => { for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(x0 + (0.15 + 0.7 * P.r()) * (x1 - x0), y0 + (0.15 + 0.7 * P.r()) * (y1 - y0), R * (0.6 + 0.6 * P.r()), 0, Math.PI * 2); g.fill(); } }, lerpHex(INK.moss, '#2F4A2A', 0.5), { depth: 0.4, shadow: 0.5, lip: 0.5 });
    P.layer((g) => { for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(x0 + P.r() * (x1 - x0), y0 + P.r() * (y1 - y0), 0.1, 0, Math.PI * 2); g.fill(); } }, accent, { depth: 0.2 });
    P.felt(0.2);
  };
}

/**
 * A level sheet of water on `ring` (any simple outline, concave too) at `level` m over the anchor, with its shore band,
 * and its islands: each a stone-rimmed tube from under the water to `height` m over it, planted on top.
 * In the hero's frame: the group stands at y = 0 of the anchor.
 */
export function waterSheet(ring: readonly Pt[], level: number, o: KitContext, islands: readonly { ring: readonly Pt[]; height: number }[] = []): Landmark {
  const r = cleanRing(ring, 0.5), b = ringBounds(r), W = b.x1 - b.x0, D = b.z1 - b.z0;
  const ppm = Math.min(8, 2048 / Math.max(W, D)), cw = Math.max(2, Math.ceil(W * ppm)), ch = Math.max(2, Math.ceil(D * ppm));
  const tex = new THREE.CanvasTexture(waterPrint(r, o, ppm, b, cw, ch)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const nrm = o.paper.normalMap.clone(); nrm.repeat.set(W / 3, D / 3); nrm.needsUpdate = true;
  const mat = paperMaterial({ map: tex, normalMap: nrm, normalScale: 0.25 });

  // the sheet: the outline cut into triangles, every one facing up
  const tris = THREE.ShapeUtils.triangulateShape(r.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [x, z] of r) { pos.push(x, level, z); uv.push((x - b.x0) / W, 1 - (z - b.z0) / D); }
  for (const t of tris) {
    const a = t[0]!, c = t[1]!, d = t[2]!, [ax, az] = r[a]!, [bx, bz] = r[c]!, [cx, cz] = r[d]!;
    // the normal's y of (a, c, d) in x-z: up when positive
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= 0) idx.push(a, c, d); else idx.push(a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const sheet = new THREE.Mesh(geo, mat); sheet.name = 'water-sheet'; sheet.receiveShadow = true; sheet.userData.noCollide = true;

  // the shore band: a wall on every edge from just over the water down under it, seen from both sides
  const top = level + 0.02, foot = level - WATER_SHORE_M;
  const sp: number[] = [], su: number[] = [], si: number[] = [];
  let run = 0;
  r.forEach(([x0, z0], i) => {
    const [x1, z1] = r[(i + 1) % r.length]!, L = Math.hypot(x1 - x0, z1 - z0), k = sp.length / 3;
    sp.push(x0, top, z0, x1, top, z1, x0, foot, z0, x1, foot, z1);
    su.push(run / 4, 1, (run + L) / 4, 1, run / 4, 0, (run + L) / 4, 0);
    run += L;
    si.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
  sg.setIndex(si); sg.computeVertexNormals();
  const stex = new THREE.CanvasTexture(shorePrint(o)); stex.colorSpace = THREE.SRGBColorSpace; stex.wrapS = THREE.RepeatWrapping;
  const shore = new THREE.Mesh(sg, paperMaterial({ map: stex, side: THREE.DoubleSide })); shore.name = 'water-shore'; shore.userData.noCollide = true;

  const grp = new THREE.Group(); grp.add(sheet, shore); grp.name = 'site-water';
  const stats: Record<string, number> = { water: 1 };
  islands.forEach((isl, i) => {
    const t = terrace(isl.ring, { ...o, seed: o.seed + 7200 + i, kind: 'terrace', height: level + isl.height, below: WATER_SHORE_M / 2 - level, lid: islandLid(o.accents[0]) });
    t.group.name = 'water-island'; t.group.traverse((m) => { m.userData.noCollide = true; });
    grp.add(t.group);
  });
  if (islands.length) stats.waterIslands = islands.length;
  return { group: grp, height: Math.max(0, level, ...islands.map((i) => level + i.height)), stats };
}
