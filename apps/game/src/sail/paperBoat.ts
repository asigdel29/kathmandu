/**
 * The boats as paper. A dunga (the valley's rowing boat) is a folded hull, a paper tube on a pointed plan with printed
 * planks, a floor of boards, two thwarts and two oars on gunwale hinges that sweep and lift with the stroke. The pedal
 * boat is a rounder hull under a striped hood with a swan standing on its bow and two pedals on a crank. The hero sits
 * on the thwart (the seat node). Units metres, +Z forward, +X left, the waterline at y = 0 (the boat floats with its
 * floor 0.08 m above it). Two seeded colour variants each.
 */
import * as THREE from 'three';
import { cardClips, makeCard, prismFold, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { D, drawnPiece, mix, shade, type Ctx, type Draw, type Paint, type Pt } from '../paper/kit.ts';
import type { Print } from '../paper/kit.ts';
import { PALETTE } from '../paper/palette.ts';
import { oneDrawPerCard } from '../paper/flatten.ts';
import { BOATS, type BoatKind } from './boat.ts';
import { oarLift, oarSweep, PEDAL_ROW, DUNGA_ROW } from './rowing.ts';

const THICK = 0.035, EDGE = 0.04, PX = 130;
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export interface BoatLivery { hull: string; band: string; accent: string; inside: string; blade: string }
export const LIVERIES: Record<BoatKind, readonly [BoatLivery, BoatLivery]> = {
  dunga: [
    { hull: PALETTE.plaster, band: PALETTE.marigold, accent: PALETTE.flagBlue, inside: PALETTE.kraft, blade: PALETTE.marigold },
    { hull: PALETTE.flagBlue, band: PALETTE.plaster, accent: PALETTE.marigold, inside: PALETTE.kraft, blade: PALETTE.plaster },
  ],
  pedal: [
    { hull: PALETTE.plaster, band: PALETTE.flagBlue, accent: PALETTE.marigold, inside: PALETTE.kraft, blade: PALETTE.brick },
    { hull: PALETTE.flagBlue, band: PALETTE.plaster, accent: PALETTE.marigold, inside: PALETTE.kraft, blade: PALETTE.brick },
  ],
};

/**
 * Hull plan rings (x, z), starting with the stern transom: the kit's prismFold lays its first edge on the front wall
 * with the rest of the plan behind it, so the hull is built with its stern first and turned half a turn into place.
 */
export function hullRing(kind: BoatKind): Pt[] {
  const { length: L, width: W } = BOATS[kind];
  if (kind === 'dunga') return [[W * 0.38, -L / 2], [-W * 0.38, -L / 2], [-W / 2, -L * 0.3], [-W / 2, L / 4], [0, L / 2], [W / 2, L / 4], [W / 2, -L * 0.3]];
  return [[W * 0.3, -L / 2], [-W * 0.3, -L / 2], [-W / 2, -L * 0.28], [-W / 2, L * 0.22], [-W * 0.32, L / 2], [W * 0.32, L / 2], [W / 2, L * 0.22], [W / 2, -L * 0.28]];
}

/** Half the hull's width at a station z: the widest x of the plan's boundary there. */
export function halfWidthAt(ring: Pt[], z: number): number {
  let w = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    if ((a[1] - z) * (b[1] - z) > 0 || a[1] === b[1]) return;
    const t = (z - a[1]) / (b[1] - a[1]);
    w = Math.max(w, Math.abs(a[0] + (b[0] - a[0]) * t));
  });
  return w;
}

export const HULL_H = 0.55;
const FLOOR_Y = 0.12;
const THWART_Y = 0.36;

/** Planked walls: rows of boards in two tones, a bright gunwale band, a dark waterline stripe and a row of rivets. */
function hullPaint(k: BoatKind, v: BoatLivery, wall: number): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0, h = b.y1 - b.y0;
    const y = (f: number) => b.y0 + f * h;
    P.fill(v.hull);
    for (let i = 0; i < 3; i++) P.layer(rect(b.x0, y(0.12 + i * 0.24), b.x1, y(0.3 + i * 0.24)), i % 2 ? shade(v.hull, -0.14) : shade(v.hull, 0.1), { rim: 0.35, depth: 0.5 });
    P.layer(rect(b.x0, y(0.84), b.x1, b.y1), v.band, { rim: 0.4, depth: 0.5 });
    P.layer(rect(b.x0, b.y0, b.x1, y(0.1)), PALETTE.ink, { depth: 0.3 });
    P.layer((g) => { for (let x = b.x0 + 0.1; x < b.x1 - 0.05; x += 0.18) { g.beginPath(); g.arc(x, y(0.92), Math.min(0.028, w * 0.05), 0, Math.PI * 2); g.fill(); } }, v.accent, { depth: 0.3 });
    if (k === 'dunga' && wall % 2 === 0) P.layer(rect(b.x0 + w * 0.3, y(0.3), b.x0 + w * 0.7, y(0.62)), v.accent, { rim: 0.3, depth: 0.4 }); // a painted panel
    P.felt(0.25);
  };
}

function boardsPaint(v: BoatLivery): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0;
    P.fill(PALETTE.kraft);
    P.layer((g) => { const n = Math.max(3, Math.round(w / 0.14)); for (let i = 0; i < n; i += 2) g.fillRect(b.x0 + 0.02 + i * (w - 0.04) / n, b.y0 + 0.02, (w - 0.04) / n - 0.015, b.y1 - b.y0 - 0.04); }, v.inside, { depth: 0.4 });
    P.felt(0.2);
  };
}

function thwartPaint(v: BoatLivery): Paint {
  return (P: Print) => {
    const b = P.box;
    P.fill(PALETTE.kraft);
    P.layer(rect(b.x0, b.y0, b.x1, b.y0 + 0.05), v.accent, { rim: 0.3 });
    P.layer(rect(b.x0, b.y1 - 0.05, b.x1, b.y1), v.accent, { rim: 0.3 });
    P.felt(0.2);
  };
}

const piece = (draw: Draw, w: number, h: number, name: string, res = 150): [Pt[], Paint] => drawnPiece(draw, { w, h, name, res, simplify: 1.0, finish: false, layer: { depth: 0.3 } });

/** An oar from above, outboard to +x for the right-hand one (mirrored for the left): handle, shaft, a long blade with a stripe. About the oarlock at x = -0.9 from the card's centre. */
function oarPiece(side: 1 | -1, v: BoatLivery, name: string): [Pt[], Paint] {
  const X = (x: number) => side * x;
  return piece((g: Ctx, ink) => {
    g.fillStyle = ink(PALETTE.plaster); D.poly(g, [[X(-1.2), 0.02], [X(-1.05), 0.02], [X(-1.05), 0.3], [X(-1.2), 0.3]]);
    g.fillStyle = ink(PALETTE.kraft); D.poly(g, [[X(-1.15), 0.1], [X(0.9), 0.1], [X(0.9), 0.22], [X(-1.15), 0.22]]);
    g.fillStyle = ink(v.blade); D.poly(g, [[X(0.85), 0.04], [X(1.35), 0.02], [X(1.45), 0.12], [X(1.45), 0.2], [X(1.35), 0.3], [X(0.85), 0.28]]);
    g.fillStyle = ink(v.accent, 'print'); D.poly(g, [[X(0.95), 0.1], [X(1.35), 0.1], [X(1.35), 0.2], [X(0.95), 0.2]]);
    g.fillStyle = ink(PALETTE.gilt); D.ell(g, X(-0.9), 0.16, 0.06, 0.06);
  }, 2.9, 0.32, name);
}

/** The swan on the pedal boat's bow: a long neck and head in profile (+x forward), a marigold beak. */
function swanPiece(v: BoatLivery): [Pt[], Paint] {
  return piece((g: Ctx, ink) => {
    g.fillStyle = ink(PALETTE.plaster); D.poly(g, [[-0.25, 0.0], [0.25, 0.0], [0.2, 0.35], [0.05, 0.62], [0.08, 0.95], [0.2, 1.1], [0.2, 1.25], [0.0, 1.28], [-0.08, 1.1], [-0.12, 0.8], [-0.2, 0.4]]);
    g.fillStyle = ink(shade(PALETTE.plaster, -0.14)); D.poly(g, [[-0.25, 0.0], [0.25, 0.0], [0.2, 0.18], [-0.22, 0.2]]);
    g.fillStyle = ink(v.accent); D.poly(g, [[0.2, 1.17], [0.42, 1.14], [0.2, 1.1]]);
    g.fillStyle = ink(PALETTE.ink, 'print'); D.ell(g, 0.1, 1.2, 0.025, 0.025);
  }, 0.9, 1.3, 'swan', 140);
}

const swanFront = (): [Pt[], Paint] => piece((g: Ctx, ink) => {
  g.fillStyle = ink(PALETTE.plaster); D.ell(g, 0, 0.3, 0.28, 0.3); D.ell(g, 0, 0.9, 0.09, 0.4);
  g.fillStyle = ink(shade(PALETTE.plaster, -0.14), 'print'); D.ell(g, 0, 0.18, 0.2, 0.12);
}, 0.6, 1.3, 'swan back', 100);

/** The hood of the pedal boat from above: stripes in the livery with a scalloped fringe on the near edge. */
function hoodPaint(v: BoatLivery): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0;
    P.fill(v.accent);
    const n = 6;
    for (let i = 0; i < n; i += 2) P.layer(rect(b.x0 + (i * w) / n, b.y0, b.x0 + ((i + 1) * w) / n, b.y1), PALETTE.plaster, { rim: 0.4, depth: 0.5 });
    P.layer((g) => { for (let x = b.x0 + 0.08; x < b.x1; x += 0.2) { g.beginPath(); g.arc(x, b.y1 - 0.02, 0.09, 0, Math.PI, true); g.fill(); } }, v.band, { depth: 0.4 });
    P.felt(0.25);
  };
}

function standing(pts: Pt[], z: number, paper: PaperTextures, paint: Paint, seed: number, x = 0): THREE.Group {
  const g = new THREE.Group();
  const m = makeCard(pts, { paint, paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 }, seed });
  m.position.set(x, 0, z); g.add(m);
  return g;
}

function lying(pts: Pt[], y: number, paper: PaperTextures, paint: Paint, seed: number): THREE.Group {
  const g = new THREE.Group();
  const m = makeCard(pts, { paint, paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 }, seed });
  m.rotation.x = Math.PI / 2;
  g.add(m); g.position.y = y;
  return g;
}

export interface BoatRig {
  root: THREE.Group;
  /** Rocks the hull a few degrees (roll and pitch, radians) on the water. */
  rock(roll: number, pitch: number): void;
  /** Pose the stroke: the oars (or pedals) at a phase 0..1 of the stroke. */
  pose(phase: number): void;
  /** The hero's seat node: the point on the floor under his hips. */
  seatFrame: THREE.Object3D;
  /** Where the seat node sits in the root's frame. */
  seat: THREE.Vector3;
  oars: THREE.Object3D[];
  clips(): { a: string; b: string; kind: string; depth: number }[];
  livery: BoatLivery;
}

const cache = new WeakMap<PaperTextures, Map<string, THREE.Group>>();

function build(kind: BoatKind, variant: 0 | 1, paper: PaperTextures): THREE.Group {
  const v = LIVERIES[kind][variant];
  const root = new THREE.Group(); root.name = `boat-${kind}-${variant}`;
  const hullG = new THREE.Group(); hullG.name = 'hull-roll'; root.add(hullG);
  const ring = hullRing(kind);
  const hull = prismFold(ring, {
    h: HULL_H, roof: 'none', roofH: 0, paper, thickness: THICK, edgeWidth: EDGE,
    paints: { wall: ring.map((_, i) => hullPaint(kind, v, i)) }, print: { pxPerUnit: PX }, back: 'mirror', center: true, seed: 61 + variant * 5,
  }) as THREE.Group;
  // centred on the mean of the plan's corners, then turned half a turn about it: the plan is back where it was drawn
  const mean = [ring.reduce((t, p) => t + p[0], 0) / ring.length, ring.reduce((t, p) => t + p[1], 0) / ring.length] as const;
  hull.rotation.y = Math.PI; hull.position.set(mean[0], 0.08, mean[1]); hull.name = 'hull'; hullG.add(hull);
  const { length: L, width: W } = BOATS[kind];
  // the floor is the hull's plan drawn in a hand's width, so the boards fill the boat; benches span the hull where they sit
  const kx = (W / 2 - 0.1) / (W / 2), kz = (L / 2 - 0.22) / (L / 2);
  const floor = lying(ring.map((p): Pt => [p[0] * kx, p[1] * kz]), FLOOR_Y + 0.08, paper, boardsPaint(v), 71); floor.name = 'floor'; hullG.add(floor);
  // the painted gunwale: a ring card laid on the wall tops, so the hull's colour shows from above as a bold outline
  const scaleRing = (kx: number, kz: number): Pt[] => ring.map((p): Pt => [p[0] * kx, p[1] * kz]);
  const gunPaint: Paint = (P: Print) => {
    const b = P.box, w = b.x1 - b.x0;
    P.fill(v.band);
    P.layer((g) => { for (let x = b.x0 + 0.05; x < b.x1 - 0.05; x += 0.22) g.fillRect(x, b.y0, 0.07, b.y1 - b.y0); }, v.accent, { depth: 0.3 });
    P.felt(0.2);
    void w;
  };
  // one mitred strip per hull edge (a ring card would count as a filled sheet to the clip check, and the pilot's legs lie inside it)
  const gunOut = scaleRing((W / 2 + 0.05) / (W / 2), (L / 2 + 0.05) / (L / 2)), gunIn = scaleRing((W / 2 - 0.09) / (W / 2), (L / 2 - 0.12) / (L / 2));
  const gunwale = new THREE.Group(); gunwale.name = 'gunwale';
  ring.forEach((_, i) => {
    const j = (i + 1) % ring.length;
    // each strip stops a hair short of its neighbours (a seam, not an overlap)
    const trim = (p: Pt, q: Pt, t: number): Pt => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0] + ((q[0] - p[0]) / d) * t, p[1] + ((q[1] - p[1]) / d) * t]; };
    const o0 = trim(gunOut[i]!, gunOut[j]!, 0.03), o1 = trim(gunOut[j]!, gunOut[i]!, 0.03), n0 = trim(gunIn[i]!, gunIn[j]!, 0.03), n1 = trim(gunIn[j]!, gunIn[i]!, 0.03);
    const strip = makeCard([o0, o1, n1, n0], { paint: gunPaint, paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 }, seed: 66 + i });
    strip.rotation.x = Math.PI / 2; strip.name = `gunwale ${i}`;
    gunwale.add(strip);
  });
  gunwale.position.y = 0.08 + HULL_H + 0.03; hullG.add(gunwale);
  const span = (z0: number, z1: number) => Math.min(halfWidthAt(ring, z0), halfWidthAt(ring, z1)) - 0.1;
  if (kind === 'dunga') {
    hullG.add(Object.assign(lying(rect(-span(-0.5, -0.12), -0.5, span(-0.5, -0.12), -0.12), THWART_Y + 0.08, paper, thwartPaint(v), 72), { name: 'thwart' }));
    hullG.add(Object.assign(lying(rect(-span(0.7, 1.0), 0.7, span(0.7, 1.0), 1.0), THWART_Y + 0.08, paper, thwartPaint(v), 73), { name: 'bow bench' }));
    for (const side of [1, -1] as const) {
      const pivot = new THREE.Group(); pivot.name = `oar ${side > 0 ? 'left' : 'right'} hinge`;
      pivot.position.set(side * (W / 2 + 0.0), 0.08 + HULL_H + 0.16, -0.28);
      const [pts, paint] = oarPiece(side, v, `oar ${side > 0 ? 'left' : 'right'}`);
      const m = makeCard(pts, { paint, paper, thickness: 0.05, edgeWidth: 0.03, pxPerUnit: 110, seed: 80 + (side > 0 ? 0 : 1), back: 'mirror', folds: [], contact: { amount: 0, height: 0 } });
      m.rotation.x = Math.PI / 2; m.position.set(side * 0.9, 0.0, -0.16); m.name = `oar ${side > 0 ? 'left' : 'right'}`;
      pivot.add(m); hullG.add(pivot);
    }
  } else {
    hullG.add(Object.assign(lying(rect(-span(-0.55, -0.15), -0.55, span(-0.55, -0.15), -0.15), THWART_Y + 0.08, paper, thwartPaint(v), 72), { name: 'seat bench' }));
    // the bow deck carries the swan: the round back of it first, the profile in front, never crossing
    hullG.add(Object.assign(lying(rect(-span(0.55, L / 2 - 0.15), 0.55, span(0.55, L / 2 - 0.15), L / 2 - 0.15), 0.08 + HULL_H + 0.06, paper, thwartPaint(v), 74), { name: 'bow deck' }));
    const [sp, sPaint] = swanFront();
    const back = standing(sp, 0.7, paper, sPaint, 75); back.position.y = 0.08 + HULL_H + 0.1; back.name = 'swan back'; hullG.add(back);
    const [pp, pPaint] = swanPiece(v);
    const side = standing(pp, 0.7 + 0.45 + 0.04, paper, pPaint, 76);
    side.children[0]!.rotation.y = -Math.PI / 2; side.position.y = 0.08 + HULL_H + 0.1; side.name = 'swan'; hullG.add(side);
    // the hood on two chunky frames
    const hood = lying(rect(-W / 2 + 0.05, -1.05, W / 2 - 0.05, 0.1), 2.22, paper, hoodPaint(v), 77); hood.name = 'hood'; hullG.add(hood);
    for (const sx of [1, -1] as const) {
      const frame = piece((g: Ctx, ink) => { g.fillStyle = ink(v.accent); D.rect(g, -0.55, 0, 0.12, 1.5); D.rect(g, 0.43, 0, 0.12, 1.5); D.rect(g, -0.55, 1.4, 1.1, 0.1); }, 1.1, 1.5, 'hood frame', 90);
      const g = new THREE.Group();
      const m = makeCard(frame[0], { paint: frame[1], paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: 90, back: 'mirror', contact: { amount: 0, height: 0 }, seed: 78 + (sx > 0 ? 0 : 1) });
      m.rotation.y = -Math.PI / 2; m.position.set(0, 0, -0.45); g.add(m); g.position.set(sx * (W / 2 - 0.08), 0.08 + HULL_H + 0.07, 0); g.name = `hood frame ${sx > 0 ? 'left' : 'right'}`;
      hullG.add(g);
    }
    for (const sx of [1, -1] as const) {
      const pedal = new THREE.Group(); pedal.name = `pedal ${sx > 0 ? 'left' : 'right'}`; pedal.position.set(sx * 0.36, THWART_Y + 0.2, 0.15);
      const arm = piece((g: Ctx, ink) => { g.fillStyle = ink(PALETTE.ink); D.rect(g, -0.045, 0, 0.09, 0.2); g.fillStyle = ink(v.band); D.rect(g, -0.1, 0.14, 0.2, 0.1); }, 0.24, 0.24, 'pedal arm', 90);
      const m = makeCard(arm[0], { paint: arm[1], paper, thickness: 0.04, edgeWidth: 0.02, pxPerUnit: 90, back: 'mirror', contact: { amount: 0, height: 0 }, seed: 79 });
      m.position.set(0, -0.0, 0); m.name = `pedal arm ${sx > 0 ? 'left' : 'right'}`; pedal.add(m); hullG.add(pedal);
    }
  }
  return root;
}

/** One boat rig of a kind and seeded variant (a clone of the cached template: shared geometry and prints). */
export function createBoat(kind: BoatKind, seed: number, paper: PaperTextures): BoatRig {
  let m = cache.get(paper);
  if (!m) { m = new Map(); cache.set(paper, m); }
  const variant = ((Math.imul(seed | 0, 2654435761) >>> 7) & 1) as 0 | 1;
  const key = `${kind}:${variant}`;
  let t = m.get(key);
  if (!t) { t = build(kind, variant, paper); oneDrawPerCard(t, paper); m.set(key, t); } // one draw a card unless `?cards=kit` (owner decision 1 of #210, #523)
  const root = t.clone(true);
  const hullG = root.getObjectByName('hull-roll')!;
  const oars = ['left', 'right'].map((s) => root.getObjectByName(`oar ${s} hinge`)).filter((o): o is THREE.Object3D => !!o);
  const pedals = ['left', 'right'].map((s) => root.getObjectByName(`pedal ${s}`)).filter((o): o is THREE.Object3D => !!o);
  const seatFrame = new THREE.Object3D(); seatFrame.name = 'seatFrame';
  const seat = new THREE.Vector3(0, THWART_Y + 0.08 + 0.02, kind === 'dunga' ? -0.3 : -0.35);
  seatFrame.position.copy(seat); hullG.add(seatFrame);
  const row = kind === 'dunga' ? DUNGA_ROW : PEDAL_ROW;
  const rig: BoatRig = {
    root, seatFrame, seat, oars, livery: LIVERIES[kind][variant],
    rock(roll, pitch) { hullG.rotation.set(pitch, 0, roll, 'YXZ'); },
    pose(phase) {
      if (kind === 'dunga') {
        const sweep = oarSweep(phase, row), lift = oarLift(phase, row);
        oars[0]!.rotation.set(0, -sweep * 0.6, lift); // left (+x): the tip swings forward on a negative yaw
        oars[1]!.rotation.set(0, sweep * 0.6, -lift);
      } else {
        pedals.forEach((p, i) => { p.rotation.x = phase * Math.PI * 2 + (i ? Math.PI : 0); });
      }
    },
    clips() { root.updateMatrixWorld(true); return cardClips(root); },
  };
  rig.pose(0);
  return rig;
}

export { mix };
