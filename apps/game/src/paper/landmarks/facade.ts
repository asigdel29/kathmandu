/**
 * `facade(options)`: a palace front. One long wall of equal bays (a paper tube cut into a few runs of whole bays so that its
 * print stays sharp, every run in one plane) under ONE roofline, a cornice in one piece over the whole length. A portico can
 * stand forward of the middle bays with columns the full height and a pediment; a pavilion can stand at each end. Walls are
 * lime-white or pink plaster, or brick. Built in metres, standing on y = 0, the front toward +z, the origin at the middle of
 * the wall's plan. The Rana palaces (Singha Durbar, Narayanhiti's old wings) and the long palace fronts of the squares need it.
 */
import * as THREE from 'three';
import { makeCard } from '../lib/paperkit-3d.js';
import { countMeshes, prism } from './common.ts';
import type { Pt } from './geometry.ts';
import { corniceWall, facadeWall, pedimentPrint, ppu, stoneLid, type Plaster } from './prints.ts';
import type { KitContext, Landmark, Solid } from './types.ts';

/** A portico: over how many middle bays, how far forward of the wall, how far over the roofline, and whether it carries a pediment. */
export interface PorticoSpec { bays: number; projection?: number; rise?: number; pediment?: boolean }
/** The pavilions at both ends: over how many bays each, how far forward of the wall (and out past its end), how far over the roofline. */
export interface PavilionSpec { bays: number; projection?: number; rise?: number }

export interface FacadeOptions extends KitContext {
  /** Length of the wall along its front, m. */
  length: number;
  /** Depth of the wall block, m. */
  depth?: number;
  /** Equal bays along the front. */
  bays: number;
  storeys: number;
  /** Height of one storey, m. */
  storeyHeight: number;
  plaster?: Plaster;
  /** An arcade on the ground storey. */
  arcade?: boolean;
  portico?: PorticoSpec;
  pavilions?: PavilionSpec;
}

/** The longest run of wall one print carries sharp, m (the print cap is 2048 px: 51 px per metre at this length). */
export const FACADE_RUN_M = 40;
/** Height of the cornice (the roofline), m, and how far it stands proud of the wall. */
const CORNICE_H = 0.7, CORNICE_OUT = 0.35;

/** The wall's bays cut into runs of whole bays, each at most `maxRun` m long, as equal as whole bays allow (the longer runs first). */
export function facadeRuns(bays: number, bayWidth: number, maxRun = FACADE_RUN_M): number[] {
  const n = Math.max(1, Math.ceil((bays * bayWidth) / maxRun - 1e-9)), lo = Math.floor(bays / n), extra = bays - lo * n;
  return Array.from({ length: n }, (_, i) => lo + (i < extra ? 1 : 0));
}

/** A rectangle of w x d centred on (cx, cz). */
const rectAt = (cx: number, cz: number, w: number, d: number): Pt[] => [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]];

export function facade(o: FacadeOptions): Landmark {
  const { length: L, bays, storeys } = o, D = o.depth ?? 8, plaster = o.plaster ?? 'white', arcade = o.arcade ?? true, t = o.thickness;
  const H = storeys * o.storeyHeight, bw = L / bays;
  const group = new THREE.Group(); group.name = 'facade';
  const solids: Solid[] = [{ ring: rectAt(0, 0, L, D), height: H + CORNICE_H }];
  let height = H + t + CORNICE_H;

  /** A block of wall: a tube on a rectangle with the bay print on its long walls, centred on (cx, cz). */
  const block = (cx: number, cz: number, w: number, d: number, h: number, n: number, seed: number, columns = false): THREE.Group => {
    const side = Math.max(1, Math.round(d / bw));
    const g = prism({ ...o, seed: o.seed + seed }, {
      ring: rectAt(0, 0, w, d), h, roof: 'none', seedOffset: 1,
      wall: (len, i) => facadeWall({ L: len, h, bays: i % 2 ? side : n, storeys, plaster, accent: o.accents[0], arcade, columns: columns && i % 2 === 0 }),
    });
    g.position.set(cx, 0, cz);
    return g;
  };
  /** A cornice in one piece on a block: a low tube a little proud of the walls, with the roof as its lid. */
  const cornice = (cx: number, cz: number, w: number, d: number, y: number, seed: number): THREE.Group => {
    const g = prism({ ...o, seed: o.seed + seed }, {
      ring: rectAt(0, 0, w + 2 * CORNICE_OUT, d + 2 * CORNICE_OUT), h: CORNICE_H, roof: 'flat', seedOffset: 2,
      wall: (len) => corniceWall(len, CORNICE_H, plaster), lid: () => stoneLid(), ppu: ppu(w, CORNICE_H, 40),
    });
    g.position.set(cx, y, cz);
    return g;
  };

  // the wall: runs of whole bays side by side in one plane
  const wall = new THREE.Group(); wall.name = 'facade-wall';
  let x = -L / 2;
  facadeRuns(bays, bw).forEach((n, i) => { const w = n * bw; wall.add(block(x + w / 2, 0, w, D, H, n, 20 + i * 31)); x += w; });
  group.add(wall);
  // the one roofline over the whole length
  const roofline = cornice(0, 0, L, D, H + t, 400); roofline.name = 'roofline'; roofline.userData.kind = 'roofline';
  group.add(roofline);

  // the portico: a block forward of the middle bays with columns the full height, its own cornice and a pediment
  if (o.portico) {
    const pb = o.portico.bays, out = o.portico.projection ?? 3, ph = H + (o.portico.rise ?? 1.5), pw = pb * bw, cz = D / 2 + out / 2;
    const g = new THREE.Group(); g.name = 'portico';
    g.add(block(0, cz, pw, out, ph, pb, 600, true), cornice(0, cz, pw, out, ph + t, 640));
    let top = ph + t + CORNICE_H;
    if (o.portico.pediment ?? true) {
      const eh = Math.max(1.2, pw * 0.16), ew = pw + 2 * CORNICE_OUT;
      const ped = makeCard([[-ew / 2, 0], [ew / 2, 0], [0, eh]], { paint: pedimentPrint(ew, eh, plaster, o.accents[1]), paper: o.paper, thickness: t, edgeWidth: t * 1.1, seed: o.seed + 680, pxPerUnit: ppu(ew, eh, 48), back: 'mirror', contact: null, folds: ['bottom'] });
      ped.position.set(0, top + t, D / 2 + out + CORNICE_OUT - t); ped.name = 'pediment'; ped.userData.noCollide = true;
      g.add(ped); top += t + eh;
    }
    group.add(g);
    solids.push({ ring: rectAt(0, cz, pw, out), height: ph + CORNICE_H });
    height = Math.max(height, top);
  }

  // the pavilions: a block over the end bays at each end, forward of the wall and out past its end
  let pavilions = 0;
  if (o.pavilions) {
    const vb = o.pavilions.bays, out = o.pavilions.projection ?? 1.5, vh = H + (o.pavilions.rise ?? 1), vw = vb * bw + out, vd = D + 2 * out;
    for (const sx of [-1, 1]) {
      const cx = sx * (L / 2 - (vb * bw) / 2 + out / 2);
      const g = new THREE.Group(); g.name = `pavilion-${pavilions}`;
      g.add(block(cx, 0, vw, vd, vh, vb, 800 + pavilions * 57), cornice(cx, 0, vw, vd, vh + t, 860 + pavilions * 57));
      group.add(g);
      solids.push({ ring: rectAt(cx, 0, vw, vd), height: vh + CORNICE_H });
      pavilions++;
    }
    height = Math.max(height, vh + t + CORNICE_H);
  }

  return { group, height, stats: { bays, storeys, rooflines: 1, portico: o.portico ? 1 : 0, pavilions, cards: countMeshes(group) }, solids };
}
