/**
 * The ground a landmark stands on, built from the hero's own footprint ring (hero.json, in the hero's frame):
 *   terrace: stone walls on the ring (a paper tube, `prismFold`) reaching `below` m under the anchor with a paved lid `height` m over it,
 *     drawn where the ring lies whatever edge the ring starts on;
 *   page: a printed region laid on the terrain (paving, stepped ghats beside a river line), cut to the ring with a torn pale fringe.
 * The page follows the heightfield (`heightAt`, metres over the anchor) a hand above it, so it never floats or sinks.
 */
import * as THREE from 'three';
import { paperMaterial } from '../lib/paperkit-3d.js';
import { rng } from '../lib/paperkit-2d.js';
import { printedCanvas, printSig } from '../prints/replay.ts';
import { prism } from './common.ts';
import { cleanRing, foldRing, insideRing, ringBounds, type Pt } from './geometry.ts';
import { INK, pavingLid, stoneWall } from './prints.ts';
import type { KitContext, Landmark, Paint } from './types.ts';

export interface SiteOptions extends KitContext {
  kind: 'terrace' | 'page' | 'none'; height: number; below: number; paving?: string;
  river?: Pt[]; riverHalfWidth?: number;
  /** Ground height over the anchor at a point in the hero's frame (the page follows it). */
  heightAt?: (x: number, z: number) => number;
  /** The terrace lid's print (paving when absent). */
  lid?: Paint;
}

/** The terrace of a site: the tube and its lid on `ring`, and the lid as the walk surface over the same ring. */
export function terrace(ring: readonly Pt[], o: SiteOptions): Landmark {
  // wound and started the way the fold keeps the plan (an L-shaped ring from some corners would come out mirrored)
  const r = foldRing(cleanRing(ring, 1.2)), h = o.height + o.below;
  const x = r.reduce((s, p) => s + p[0], 0) / r.length, z = r.reduce((s, p) => s + p[1], 0) / r.length;
  const lid = o.lid;
  const g = prism({ ...o, seed: o.seed + 5000 }, { ring: r, h, roof: 'flat', wall: (L) => stoneWall(L, h, o.accents[1]), lid: () => lid ?? pavingLid(o.accents[0]), seedOffset: 1, ppu: 40, effects: 0 });
  // the fold lays the first edge of its ring along +x: turn the tube back so that it stands on the ring as the footprint gives it
  const [a0, a1] = r as [Pt, Pt];
  g.rotation.y = -Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
  g.position.set(x, -o.below, z); g.name = 'site-terrace';
  const grp = new THREE.Group(); grp.add(g); grp.name = 'site';
  return { group: grp, height: o.height, stats: { walls: r.length }, solids: [], heightAt: (px, pz) => (insideRing(r, px, pz) ? o.height : null) };
}

/** A polyline cut into segments with their boxes, so that a point far from the line is turned away without measuring each segment. */
export interface Polyline { seg: Float64Array; n: number; box: [number, number, number, number] }

export function polylineOf(line: readonly Pt[]): Polyline {
  const n = Math.max(0, line.length - 1), seg = new Float64Array(n * 4);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const [ax, az] = line[i]!, [bx, bz] = line[i + 1]!;
    seg.set([ax, az, bx, bz], i * 4);
    x0 = Math.min(x0, ax, bx); x1 = Math.max(x1, ax, bx); z0 = Math.min(z0, az, bz); z1 = Math.max(z1, az, bz);
  }
  return { seg, n, box: [x0, z0, x1, z1] };
}

/**
 * Distance from a point to a polyline, when it is under `cap` (a point that is further gets `Infinity`: the ghat bands
 * stop at 1.5 half widths, so how far a far point is never matters).
 */
export function polylineDistance(line: Polyline, x: number, z: number, cap: number): number {
  const [x0, z0, x1, z1] = line.box;
  if (x < x0 - cap || x > x1 + cap || z < z0 - cap || z > z1 + cap) return Infinity;
  const seg = line.seg;
  let best2 = cap * cap;
  let found = false;
  for (let i = 0; i < line.n; i++) {
    const ax = seg[i * 4]!, az = seg[i * 4 + 1]!, bx = seg[i * 4 + 2]!, bz = seg[i * 4 + 3]!;
    if ((x < ax - cap && x < bx - cap) || (x > ax + cap && x > bx + cap) || (z < az - cap && z < bz - cap) || (z > az + cap && z > bz + cap)) continue;
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const ex = x - (ax + t * dx), ez = z - (az + t * dz), d2 = ex * ex + ez * ez;
    if (d2 < best2) { best2 = d2; found = true; }
  }
  return found ? Math.sqrt(best2) : Infinity;
}

export type RiverBand = 'wash' | 'stoneDark' | 'stone' | 'stoneLit';

/** Which print lies at distance `d` from the river line of half width `hw`: the wash in the middle, then three stepped ghat stones going out (darkest first), then paving (null). */
export function riverBandAt(d: number, hw: number): RiverBand | null {
  if (d < hw) return 'wash';
  if (d < hw * 1.12) return 'stoneDark';
  if (d < hw * 1.28) return 'stone';
  if (d < hw * 1.5) return 'stoneLit';
  return null;
}

export function printedPage(ring: readonly Pt[], o: SiteOptions): Landmark {
  const r = cleanRing(ring, 0.5), b = ringBounds(r), W = b.x1 - b.x0, D = b.z1 - b.z0;
  const ppm = Math.min(14, 2048 / Math.max(W, D)), cw = Math.ceil(W * ppm), ch = Math.ceil(D * ppm);
  const key = `page:${printSig([...r, ...(o.river ?? [])], { seed: o.seed, pxPerUnit: ppm, scale: o.riverHalfWidth ?? 9 })}:${o.paving ?? ''}:${o.accents[0]}:${o.river?.length ?? 0}`;
  const px = (x: number) => (x - b.x0) * ppm, pz = (z: number) => (z - b.z0) * ppm;
  const c = printedCanvas(key, cw, ch, (cv) => {
    const g = (cv as HTMLCanvasElement).getContext('2d')!, rnd = rng(o.seed + 7000);
    const path = () => { g.beginPath(); r.forEach(([x, z], i) => (i ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z)))); g.closePath(); };
    g.save(); path(); g.clip();
    // paving: cream slabs with darker joints
    g.fillStyle = o.paving ?? INK.pavingDark; g.fillRect(0, 0, cw, ch);
    const s = 1.1 * ppm;
    for (let y = 0; y < ch; y += s) for (let x = (Math.floor(y / s) % 2) * s * 0.5; x < cw; x += s) {
      g.fillStyle = rnd() < 0.5 ? INK.paving : rnd() < 0.5 ? '#D8C8A6' : '#C4B08C'; g.fillRect(x + 1, y + 1, s - 2, s - 2);
    }
    // the river line: stepped stone ghats on both banks, a grey-green wash between
    const line = o.river;
    if (line && line.length > 1) {
      const hw = o.riverHalfWidth ?? 9, inks: Record<RiverBand, string> = { wash: '#7E8468', stoneDark: INK.stoneDark, stone: INK.stone, stoneLit: INK.stoneLit };
      const step = 1.5, poly = polylineOf(line), cap = hw * 1.5, dist = (x: number, z: number) => polylineDistance(poly, x, z, cap);
      for (let y = 0; y < ch; y += step) for (let x = 0; x < cw; x += step) {
        const wx = b.x0 + (x + step / 2) / ppm, wz = b.z0 + (y + step / 2) / ppm, band = riverBandAt(dist(wx, wz), hw);
        if (band) { g.fillStyle = band === 'wash' ? mixWash(inks.wash, rnd() * 0.12) : inks[band]; g.fillRect(x, y, step + 1, step + 1); }
      }
      // ripple marks along the water
      g.strokeStyle = 'rgba(236,226,204,0.55)'; g.lineWidth = Math.max(1, 0.12 * ppm); g.lineCap = 'round';
      for (let i = 0; i < line.length - 1; i++) {
        const [ax, az] = line[i]!, [bx, bz] = line[i + 1]!, n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / 6));
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, off = (rnd() - 0.5) * hw * 0.9, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1; const x = ax + dx * t - dz / L * off, z = az + dz * t + dx / L * off; g.beginPath(); g.moveTo(px(x), pz(z)); g.lineTo(px(x + dx / L * 2.4), pz(z + dz / L * 2.4)); g.stroke(); }
      }
    }
    // marigold petals scattered on the paving
    g.fillStyle = o.accents[0];
    for (let i = 0; i < Math.round(W * D / 260); i++) { g.beginPath(); g.arc(rnd() * cw, rnd() * ch, 0.1 * ppm, 0, Math.PI * 2); g.fill(); }
    g.restore();
    // the torn pale fringe along the cut
    path(); g.strokeStyle = 'rgba(246,238,220,0.9)'; g.lineWidth = Math.max(2, 0.28 * ppm); g.lineJoin = 'round'; g.stroke();
    path(); g.strokeStyle = 'rgba(110,84,56,0.5)'; g.lineWidth = Math.max(1, 0.07 * ppm); g.stroke();
  }) as HTMLCanvasElement;

  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const nrm = o.paper.normalMap.clone(); nrm.repeat.set(W / 3, D / 3); nrm.needsUpdate = true;
  const mat = paperMaterial({ map: tex, normalMap: nrm, normalScale: 0.4, alphaTest: 0.5 });
  mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;

  const nx = Math.max(2, Math.ceil(W / 2)), nz = Math.max(2, Math.ceil(D / 2)), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = b.x0 + (i / nx) * W, z = b.z0 + (j / nz) * D;
    pos.push(x, (o.heightAt?.(x, z) ?? 0) + 0.07, z); uv.push(i / nx, 1 - j / nz);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, bb = a + 1, cc = a + nx + 1, dd = cc + 1; idx.push(a, cc, bb, bb, cc, dd); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.name = 'site-page'; mesh.userData.ground = true; mesh.userData.noCollide = true;
  const grp = new THREE.Group(); grp.add(mesh); grp.name = 'site';
  return { group: grp, height: 0, stats: { quads: nx * nz }, solids: [] };
}

const mixWash = (hex: string, k: number): string => {
  const c = new THREE.Color(hex); c.offsetHSL(0, 0, -k); return `#${c.getHexString()}`;
};

export function site(ring: readonly Pt[], o: SiteOptions): Landmark | null {
  if (o.kind === 'terrace') return terrace(ring, o);
  if (o.kind === 'page') return printedPage(ring, o);
  return null;
}
