/**
 * Paper planes: a box-folded fuselage, card wings, fin and tailplane, printed with the airline's livery. Three
 * constructions (airliner, turboprop, helicopter), each built once per (class, livery) at the class's default
 * wingspan and cloned for every aircraft, scaled to its real wingspan by the toy factor AIR_SCALE.
 *
 * Frame of a plane: origin on the ground under the fuselage centre, +Z forward (the nose), +X the left, +Y up.
 *
 * Every part is a printed card; nothing is sculpted:
 *   fuselage    prismFold on an 8-sided plan (flat-topped, nose and tail chamfered), walls printed with belly, cheat
 *               line, window row, the airline's name and the tail colour; the lid prints the roof
 *   wings, tailplane   horizontal cards, each on a hinge along the fuselage side: folded up they stand like a closed book
 *   fin         a vertical card hinged on the fuselage top, lying along it when folded
 *   engines     small prismFold boxes under the wings (turboprops carry a four-blade paper propeller card)
 *   rotors      two crossed bars on a mast (helicopter)
 *   lights      nav lights (red left, green right, white tail) as small lit panes: faint by day, lit at night
 *
 * Rise: the fuselage unfolds and the wings, tailplane and fin swing open on springs, staggered: a plane that comes
 * into range stands up the way a pop-up does, and one that leaves folds flat again.
 */
import * as THREE from 'three';
import { FlapSpring } from '../paper/lib/paper-motion.js';
import * as kit3d from '../paper/lib/paperkit-3d.js';
import { makeCard, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { registerGlow } from '../paper/glow.ts';
import { oneDrawPerCard } from '../paper/flatten.ts';
import { PALETTE } from '../paper/palette.ts';
import type { Paint, Print } from '../paper/kit.ts';
import type { AircraftClass } from './classify.ts';
import { liveryFor, type Livery } from './livery.ts';

type Pt = [number, number];
const prismFold = (kit3d as unknown as { prismFold(fp: Pt[], opts: Record<string, unknown>): THREE.Group }).prismFold;

/** Toy scale of the planes against the real wingspan: an A320 is ~21 m across, so it fits the diorama frame. */
export const AIR_SCALE = 0.6;
/** Default wingspan each class is modelled at (metres, before AIR_SCALE). */
export const MODEL_SPAN_M: Readonly<Record<AircraftClass, number>> = { airliner: 36, turboprop: 27, helicopter: 11 };

const PX = 36; // print pixels per metre of the modelled plane
const THICK = 0.1;
const EDGE = 0.06;
const INK = PALETTE.ink;
const WINDOW = '#3A3A44';
const HALF_PI = Math.PI / 2;
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

interface Spec {
  L: number; w: number; h: number; gearH: number;
  noseLen: number; tailLen: number; noseW: number; tailW: number;
  wing: { yFrac: number; rootChord: number; tipChord: number; sweepDeg: number; zLE: number; span: number };
  stab: { span: number; rootChord: number; tipChord: number; sweepDeg: number; zLE: number; tee: boolean };
  fin: { height: number; baseFront: number; baseRear: number; topFront: number; topRear: number };
  engines: { x: number; len: number; w: number; h: number; zFromLE: number; prop: number }[];
}

const AIRLINER: Spec = {
  L: 36, w: 3.9, h: 4.1, gearH: 1.9, noseLen: 6.4, tailLen: 8.5, noseW: 0.42, tailW: 0.22,
  wing: { yFrac: 0.22, rootChord: 6.4, tipChord: 1.8, sweepDeg: 26, zLE: 3.0, span: 36 },
  stab: { span: 12.4, rootChord: 3.6, tipChord: 1.3, sweepDeg: 30, zLE: -18 + 4.8, tee: false },
  fin: { height: 6.4, baseFront: -18 + 9.0, baseRear: -18 + 1.6, topFront: -18 + 5.2, topRear: -18 + 1.8 },
  engines: [{ x: 5.7, len: 4.6, w: 2.3, h: 2.3, zFromLE: 1.4, prop: 0 }, { x: -5.7, len: 4.6, w: 2.3, h: 2.3, zFromLE: 1.4, prop: 0 }],
};
const TURBOPROP: Spec = {
  L: 26, w: 2.9, h: 3.1, gearH: 1.5, noseLen: 4.6, tailLen: 7.5, noseW: 0.4, tailW: 0.18,
  wing: { yFrac: 0.85, rootChord: 2.9, tipChord: 1.8, sweepDeg: 3, zLE: 2.4, span: 27 },
  stab: { span: 9.2, rootChord: 2.4, tipChord: 1.3, sweepDeg: 8, zLE: -13 + 3.4, tee: true },
  fin: { height: 5.2, baseFront: -13 + 8.0, baseRear: -13 + 1.4, topFront: -13 + 4.6, topRear: -13 + 1.4 },
  engines: [{ x: 4.6, len: 4.2, w: 1.5, h: 1.6, zFromLE: 1.6, prop: 1.7 }, { x: -4.6, len: 4.2, w: 1.5, h: 1.6, zFromLE: 1.6, prop: 1.7 }],
};

/* ------------------------------------------------------------------------------------------------------------ */
/* prints                                                                                                         */
/* ------------------------------------------------------------------------------------------------------------ */

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string): void {
  g.save(); g.translate(x, y); g.scale(1, -1);
  g.font = `700 ${size}px "Trebuchet MS", "Gill Sans", sans-serif`; g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText(s, 0, 0); g.restore();
}

/** One long side wall; `tailAtStart` says which end is the tail (the right wall runs tail to nose, the left nose to tail). */
function sidePaint(lv: Livery, tailAtStart: boolean, cls: AircraftClass): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0, h = b.y1 - b.y0;
    const y = (f: number) => b.y0 + f * h;
    P.fill(lv.body);
    P.layer(rect(b.x0, b.y0, b.x1, y(0.34)), lv.belly, { rim: 0.25, depth: 0.5 });
    // the livery's colour sweeps up the tail end
    const tx0 = tailAtStart ? b.x0 : b.x1 - w * 0.2, tx1 = tailAtStart ? b.x0 + w * 0.2 : b.x1;
    P.layer(rect(tx0, b.y0, tx1, b.y1), lv.tail, { rim: 0.2, depth: 0.5 });
    P.layer(rect(b.x0, y(0.4), b.x1, y(0.5)), lv.stripe, { rim: 0.2, depth: 0.4 }); // cheat line
    // windows (a lit pane each at night), forward of the tail colour
    const x0 = tailAtStart ? b.x0 + w * 0.24 : b.x0 + w * 0.06, x1 = tailAtStart ? b.x1 - w * 0.07 : b.x1 - w * 0.24;
    const n = Math.max(6, Math.round((x1 - x0) / (cls === 'turboprop' ? 1.25 : 1.5))), step = (x1 - x0) / n;
    const win = (g: CanvasRenderingContext2D) => { for (let i = 0; i < n; i++) g.fillRect(x0 + i * step + step * 0.18, y(0.6), step * 0.58, y(0.78) - y(0.6)); };
    P.layer(win, WINDOW, { depth: 0.35 });
    P.glow(win);
    P.draw((g) => text(g, lv.name, x0, y(0.9), h * 0.17, lv.text)); // the airline's name along the upper body
    P.felt(0.22);
  };
}

const capPaint = (color: string, accent?: string): Paint => (P: Print) => {
  const b = P.box; P.fill(color);
  if (accent) P.layer(rect(b.x0, b.y0, b.x1, b.y0 + (b.y1 - b.y0) * 0.34), accent, { rim: 0.2, depth: 0.4 });
  P.felt(0.2);
};
const nosePaint = (lv: Livery): Paint => (P: Print) => {
  const b = P.box, w = b.x1 - b.x0, h = b.y1 - b.y0;
  P.fill(lv.body);
  P.layer(rect(b.x0, b.y0, b.x1, b.y0 + h * 0.34), lv.belly, { rim: 0.2, depth: 0.4 });
  P.layer(rect(b.x0 + w * 0.12, b.y0 + h * 0.58, b.x1 - w * 0.12, b.y0 + h * 0.8), INK, { rim: 0.2, depth: 0.4 }); // the cockpit panes
  P.felt(0.2);
};
const roofPaint = (lv: Livery): Paint => (P: Print) => {
  const b = P.box, w = b.x1 - b.x0, d = b.y1 - b.y0;
  P.fill(lv.body);
  P.layer(rect(b.x0 + w * 0.46, b.y0 + d * 0.06, b.x1 - w * 0.46, b.y1 - d * 0.06), lv.belly, { rim: 0.2, depth: 0.4 }); // the spine seam
  P.layer(rect(b.x0, b.y0, b.x1, b.y0 + d * 0.22), lv.tail, { rim: 0.2, depth: 0.4 });
  P.felt(0.2);
};
const wingPaint = (lv: Livery, tipRight: boolean): Paint => (P: Print) => {
  const b = P.box, w = b.x1 - b.x0, d = b.y1 - b.y0;
  P.fill(lv.body);
  // flap and aileron panels along the trailing edge, the tip in the livery's colour, a leading-edge band
  P.layer((g) => { for (let i = 0; i < 3; i++) g.fillRect(b.x0 + w * (0.08 + i * 0.3), b.y0, w * 0.26, d * 0.22); }, lv.belly, { rim: 0.2, depth: 0.5 });
  P.layer(rect(tipRight ? b.x1 - w * 0.1 : b.x0, b.y0, tipRight ? b.x1 : b.x0 + w * 0.1, b.y1), lv.tail, { rim: 0.2, depth: 0.5 });
  P.layer(rect(b.x0, b.y1 - d * 0.09, b.x1, b.y1), lv.stripe, { depth: 0.4 });
  P.felt(0.2);
};
const finPaint = (lv: Livery): Paint => (P: Print) => {
  const b = P.box, w = b.x1 - b.x0, h = b.y1 - b.y0;
  P.fill(lv.tail);
  // a sweep of the stripe colour and a ring motif: shapes only, never a mark
  P.layer([[b.x0, b.y0 + h * 0.18], [b.x1, b.y0 + h * 0.5], [b.x1, b.y0 + h * 0.66], [b.x0, b.y0 + h * 0.34]], lv.stripe, { rim: 0.2, depth: 0.5 });
  P.layer((g) => { g.beginPath(); g.arc(b.x0 + w * 0.5, b.y0 + h * 0.8, Math.min(w, h) * 0.12, 0, Math.PI * 2); g.fill(); }, lv.body, { depth: 0.4 });
  P.felt(0.2);
};
const solid = (color: string, accent?: string): Paint => (P: Print) => {
  P.fill(color);
  if (accent) P.layer(rect(P.box.x0, P.box.y0, P.box.x1, P.box.y0 + (P.box.y1 - P.box.y0) * 0.18), accent, { depth: 0.4 });
  P.felt(0.2);
};
const lampPaint = (color: string): Paint => (P: Print) => { P.fill(color); P.glow((g) => g.fillRect(P.box.x0, P.box.y0, P.box.x1 - P.box.x0, P.box.y1 - P.box.y0)); };

/* ------------------------------------------------------------------------------------------------------------ */
/* parts                                                                                                          */
/* ------------------------------------------------------------------------------------------------------------ */

const card = (pts: Pt[], paper: PaperTextures, paint: Paint, extra: Record<string, unknown> = {}): THREE.Mesh =>
  makeCard(pts, { paint, paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 }, ...extra });

/** A horizontal card in a group: `pts` are (x, z) in the plane's frame; the printed face is up. */
function flatCard(pts: Pt[], paper: PaperTextures, paint: Paint, extra: Record<string, unknown> = {}): THREE.Group {
  const g = new THREE.Group();
  const m = card(pts.map(([x, z]) => [x, -z] as Pt), paper, paint, extra);
  m.rotation.x = -HALF_PI;
  g.add(m);
  return g;
}

/** Planform of one wing or tailplane half on the +X side: root at x = 0, tip at x = span. z is forward. */
function planform(span: number, rootChord: number, tipChord: number, sweepDeg: number, zLE: number): Pt[] {
  const tipLE = zLE - span * Math.tan((sweepDeg * Math.PI) / 180);
  return [[0, zLE], [span, tipLE], [span, tipLE - tipChord], [0, zLE - rootChord]];
}
const mirrorX = (pts: Pt[]): Pt[] => pts.map(([x, z]) => [-x, z] as Pt).reverse();
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * One hinge of a plane, as data so that a clone can replay it on its own nodes:
 *  prism   a prismFold (its own unfold)           rot  swing about an axis by (1 - p) * `fold` radians
 */
export type HingeKind = { type: 'prism' } | { type: 'rot'; axis: 'x' | 'y' | 'z'; fold: number; from?: number };
export interface Hinged { node: THREE.Object3D; kind: HingeKind; delay: number }

/** Copy the local transforms of `from`'s subtree onto `to`'s twin subtree (same shape). */
function copyPose(from: THREE.Object3D, to: THREE.Object3D): void {
  to.position.copy(from.position); to.rotation.copy(from.rotation); to.scale.copy(from.scale);
  from.children.forEach((c, i) => copyPose(c, to.children[i]!));
}

/**
 * Pose one hinge at p. A prism fold's unfold function lives on the template (userData functions do not survive a
 * clone), so the template is posed and its transforms are copied onto the clone's twin nodes.
 */
export function applyHinge(h: Hinged, target: THREE.Object3D, p: number): void {
  const kind = h.kind;
  if (kind.type === 'prism') { (h.node.userData.follow as (p: number) => void)(p); copyPose(h.node, target); return; }
  const q = kind.from === undefined ? p : smooth(kind.from, 1, p);
  target.rotation[kind.axis] = (1 - q) * kind.fold;
}

export interface PlaneRig {
  root: THREE.Group;
  cls: AircraftClass;
  /** Propellers and rotors to spin (radians per second about their own axis). */
  spinners: { node: THREE.Object3D; axis: 'z' | 'y'; rate: number }[];
  hinges: Hinged[];
  gear: THREE.Object3D | null;
  /** Length of the landing gear: the belly's height over the ground, metres at the template's scale. */
  gearHeight: number;
  /** The nav-light panes (red left, green right, white). */
  lights: THREE.Object3D[];
}

function fuselageFootprint(s: Spec): Pt[] {
  const { L: len, w, noseLen, tailLen, noseW, tailW } = s;
  return [
    [-len / 2 + tailLen, 0], [len / 2 - noseLen, 0],                  // right wall, tail to nose (the front wall)
    [len / 2, -w * (1 - noseW) / 2], [len / 2, -w * (1 + noseW) / 2], // nose slant and cap
    [len / 2 - noseLen, -w],                                          // left wall, nose to tail
    [-len / 2 + tailLen, -w], [-len / 2, -w * (1 + tailW) / 2], [-len / 2, -w * (1 - tailW) / 2],
  ];
}

const wheelPts = (R: number): Pt[] => Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2) * R, Math.sin((i / 16) * Math.PI * 2) * R] as Pt);

/** Landing gear hanging from the belly: a group whose origin is at belly height, legs pointing down. */
function buildGear(paper: PaperTextures, gearH: number, legs: { x: number; z: number; R: number }[]): THREE.Group {
  const gear = new THREE.Group(); gear.position.y = gearH;
  for (const l of legs) {
    const g = new THREE.Group(); g.position.set(l.x, 0, l.z);
    const strut = card(rect(-0.12, -gearH + l.R, 0.12, 0), paper, solid('#5E5348'));
    strut.rotation.y = HALF_PI;
    const wheel = card(wheelPts(l.R), paper, solid('#4A3B30', '#8F7259'));
    wheel.rotation.y = HALF_PI; wheel.position.y = -gearH + l.R;
    g.add(strut, wheel); gear.add(g);
  }
  return gear;
}

function buildFixedWing(cls: 'airliner' | 'turboprop', lv: Livery, paper: PaperTextures): PlaneRig {
  const s = cls === 'airliner' ? AIRLINER : TURBOPROP;
  const root = new THREE.Group(); root.name = `plane-${cls}`;
  const hinges: Hinged[] = []; const spinners: PlaneRig['spinners'] = []; const lights: THREE.Object3D[] = [];

  // fuselage: prism fold on the 8-sided plan, turned so its front wall is the right side and the nose points +Z
  const walls: Paint[] = [
    sidePaint(lv, true, cls), nosePaint(lv), capPaint(lv.body, lv.belly), nosePaint(lv),
    sidePaint(lv, false, cls), capPaint(lv.tail), capPaint(lv.tail), capPaint(lv.tail),
  ];
  const fus = prismFold(fuselageFootprint(s), { h: s.h, roof: 'flat', paper, thickness: THICK, edgeWidth: EDGE, paints: { wall: walls, roof: roofPaint(lv) }, print: { pxPerUnit: PX }, center: true, seed: 5 });
  const fusYaw = new THREE.Group(); fusYaw.rotation.y = -HALF_PI; fusYaw.position.y = s.gearH; fusYaw.add(fus);
  root.add(fusYaw);
  hinges.push({ node: fus, kind: { type: 'prism' }, delay: 0 });

  const yTop = s.gearH + s.h;
  const yWing = s.gearH + s.h * s.wing.yFrac;
  const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);

  // wings: hinged at the fuselage side, folded up standing like a closed book
  const wspan = s.wing.span / 2 - s.w / 2;
  for (const side of [1, -1] as const) {
    const pts = planform(wspan, s.wing.rootChord, s.wing.tipChord, s.wing.sweepDeg, s.wing.zLE);
    const g = flatCard(side > 0 ? pts : mirrorX(pts), paper, wingPaint(lv, true));
    const pivot = new THREE.Group(); pivot.position.set(side * (s.w / 2 + 0.06), yWing, 0); pivot.add(g);
    root.add(pivot);
    hinges.push({ node: pivot, kind: { type: 'rot', axis: 'z', fold: side * (HALF_PI - 0.02) }, delay: 0.06 });
    // nav light: a small pane on the wing tip (red on the left, green on the right)
    const tipZ = s.wing.zLE - wspan * tan(s.wing.sweepDeg) - s.wing.tipChord / 2;
    const lamp = flatCard(rect(-0.32, -0.32, 0.32, 0.32), paper, lampPaint(side > 0 ? '#C84A3A' : '#4FA36B'), { glowColor: side > 0 ? '#FF3A2A' : '#3AFF7A' });
    lamp.position.set(side * (wspan - 0.9), 0.12, tipZ);
    g.add(lamp); lights.push(lamp);
  }

  // tailplane
  const stabSpan = s.stab.span / 2 - (s.stab.tee ? 0.12 : 0.62);
  const yStab = s.stab.tee ? yTop + s.fin.height * 0.92 : s.gearH + s.h * 0.5;
  for (const side of [1, -1] as const) {
    const pts = planform(stabSpan, s.stab.rootChord, s.stab.tipChord, s.stab.sweepDeg, s.stab.zLE);
    const g = flatCard(side > 0 ? pts : mirrorX(pts), paper, wingPaint(lv, true));
    const pivot = new THREE.Group(); pivot.position.set(side * (s.stab.tee ? 0.12 : 0.62), yStab, 0); pivot.add(g);
    root.add(pivot);
    hinges.push({ node: pivot, kind: { type: 'rot', axis: 'z', fold: side * (HALF_PI - 0.02), from: 0.1 }, delay: 0.16 });
  }

  // fin: a vertical card on the fuselage top, hinged along its base, lying over to the right when folded
  const f = s.fin;
  const finCard = card([[f.baseRear, 0], [f.baseFront, 0], [f.topFront, f.height], [f.topRear, f.height]], paper, finPaint(lv), { folds: ['bottom'] });
  finCard.rotation.y = -HALF_PI;   // card x -> world z (forward)
  const finHinge = new THREE.Group(); finHinge.position.set(0, yTop + 0.05, 0); finHinge.add(finCard);
  root.add(finHinge);
  hinges.push({ node: finHinge, kind: { type: 'rot', axis: 'z', fold: HALF_PI - 0.03 }, delay: 0.12 });
  // the white tail lamp at the top of the fin's trailing edge
  const tailLamp = card(rect(-0.3, -0.3, 0.3, 0.3), paper, lampPaint('#EFE3C9'), { glowColor: '#FFFFFF' });
  tailLamp.position.set(f.topRear + 0.05, f.height - 0.5, 0);
  finCard.add(tailLamp); lights.push(tailLamp);

  // engines: small prism folds under the wing; a paper propeller on the turboprops
  for (const e of s.engines) {
    const hw = e.w / 2, hl = e.len;
    const fp: Pt[] = [[-hl / 2 + 0.5, 0], [hl / 2 - 0.5, 0], [hl / 2, -hw * 0.5], [hl / 2, -hw * 1.5], [hl / 2 - 0.5, -e.w], [-hl / 2 + 0.5, -e.w], [-hl / 2, -hw * 1.5], [-hl / 2, -hw * 0.5]];
    const nac = prismFold(fp, {
      h: e.h, roof: 'flat', paper, thickness: THICK * 0.8, edgeWidth: EDGE, print: { pxPerUnit: PX }, center: true, seed: 9,
      paints: { wall: [solid(lv.belly, lv.tail), solid(lv.tail), solid(lv.stripe), solid(lv.tail), solid(lv.belly, lv.tail), solid(lv.belly), solid(lv.belly), solid(lv.belly)], roof: solid(lv.belly) },
    });
    const yaw = new THREE.Group(); yaw.rotation.y = -HALF_PI; yaw.add(nac);
    const zLE = s.wing.zLE - Math.abs(e.x) * tan(s.wing.sweepDeg);
    const place = new THREE.Group();
    place.position.set(e.x, yWing - THICK - e.h - (cls === 'turboprop' ? 0.05 : 0), zLE + e.zFromLE - e.len / 2 + (cls === 'turboprop' ? 1.8 : 0));
    place.add(yaw); root.add(place);
    hinges.push({ node: nac, kind: { type: 'prism' }, delay: 0.1 });
    if (e.prop > 0) {
      const a = e.prop * 0.11, r = e.prop;
      const cross: Pt[] = [[-r, -a], [-a, -a], [-a, -r], [a, -r], [a, -a], [r, -a], [r, a], [a, a], [a, r], [-a, r], [-a, a], [-r, a]];
      const spin = new THREE.Group();
      spin.add(card(cross, paper, solid(lv.tail, lv.belly)));
      const hub = card(rect(-0.3, -0.3, 0.3, 0.3), paper, solid(lv.stripe)); hub.position.z = THICK * 1.2; spin.add(hub);
      spin.position.set(0, e.h / 2, e.len / 2 + 0.35);   // stands in XY facing +Z at the nacelle's nose
      place.add(spin);
      spinners.push({ node: spin, axis: 'z', rate: 14 });
    }
  }

  const R = s.gearH * 0.3;
  const gear = buildGear(paper, s.gearH, [
    { x: 0, z: s.L / 2 - s.noseLen - 1.2, R: R * 0.8 },
    { x: 1.5, z: s.wing.zLE - 3.2, R }, { x: -1.5, z: s.wing.zLE - 3.2, R },
  ]);
  root.add(gear);
  return { root, cls, spinners, hinges, gear, gearHeight: s.gearH, lights };
}

function buildHelicopter(lv: Livery, paper: PaperTextures): PlaneRig {
  const root = new THREE.Group(); root.name = 'plane-helicopter';
  const hinges: Hinged[] = []; const spinners: PlaneRig['spinners'] = []; const lights: THREE.Object3D[] = [];
  const D = 11, bl = 3.6, bw = 1.9, bh = 1.9, skid = 0.6;
  const fp: Pt[] = [[-bl / 2 + 0.5, 0], [bl / 2 - 0.9, 0], [bl / 2, -bw * 0.28], [bl / 2, -bw * 0.72], [bl / 2 - 0.9, -bw], [-bl / 2 + 0.5, -bw], [-bl / 2, -bw * 0.78], [-bl / 2, -bw * 0.22]];
  const walls: Paint[] = [sidePaint(lv, true, 'turboprop'), nosePaint(lv), capPaint(lv.body, lv.belly), nosePaint(lv), sidePaint(lv, false, 'turboprop'), capPaint(lv.tail), capPaint(lv.tail), capPaint(lv.tail)];
  const fus = prismFold(fp, { h: bh, roof: 'flat', paper, thickness: THICK, edgeWidth: EDGE, paints: { wall: walls, roof: capPaint(lv.tail, lv.belly) }, print: { pxPerUnit: PX * 1.8 }, center: true, seed: 3 });
  const yaw = new THREE.Group(); yaw.rotation.y = -HALF_PI; yaw.position.y = skid; yaw.add(fus); root.add(yaw);
  hinges.push({ node: fus, kind: { type: 'prism' }, delay: 0 });
  // tail boom: a tapering vertical card hinged on the body's rear edge (it swings in from the side), then a fin
  const boom = card([[0, 0], [4.6, 0.25], [4.6, 0.85], [0, 1.0]], paper, solid(lv.body, lv.tail), { folds: ['left'] });
  boom.rotation.y = HALF_PI;   // card x -> world -z (backward)
  const boomHinge = new THREE.Group(); boomHinge.position.set(0, skid + bh * 0.62, -bl / 2 - 0.05); boomHinge.add(boom); root.add(boomHinge);
  hinges.push({ node: boomHinge, kind: { type: 'rot', axis: 'y', fold: -(HALF_PI - 0.03) }, delay: 0.1 });
  const fin = card([[0, 0], [1.3, 0], [0.6, 1.9], [0, 1.9]], paper, finPaint(lv), { folds: ['bottom'] });
  fin.rotation.y = HALF_PI;
  const finH = new THREE.Group(); finH.position.set(0, skid + bh * 0.62 + 0.6, -bl / 2 - 4.5); finH.add(fin); root.add(finH);
  hinges.push({ node: finH, kind: { type: 'rot', axis: 'z', fold: HALF_PI - 0.03 }, delay: 0.2 });
  // main rotor: two crossed bars on a mast, one a hair above the other
  const mast = card(rect(-0.12, 0, 0.12, 0.7), paper, solid('#5E5348'));
  mast.position.set(0, skid + bh, 0); root.add(mast);
  const rotor = new THREE.Group(); rotor.position.set(0, skid + bh + 0.7, 0);
  for (let i = 0; i < 2; i++) {
    const bar = flatCard(rect(-D / 2, -0.3, D / 2, 0.3), paper, solid(lv.tail, lv.belly));
    bar.rotation.y = i * HALF_PI; bar.position.y = i * 0.16; rotor.add(bar);
  }
  root.add(rotor);
  spinners.push({ node: rotor, axis: 'y', rate: 22 });
  // skids: a thin horizontal card each, on two struts
  for (const side of [1, -1] as const) {
    const sk = flatCard(rect(-1.7, -0.16, 1.7, 0.16), paper, solid('#5E5348')); sk.position.set(side * 1.0, 0.1, 0); root.add(sk);
    for (const z of [-0.9, 0.9]) { const st = card(rect(-0.1, 0, 0.1, skid), paper, solid('#5E5348')); st.rotation.y = HALF_PI; st.position.set(side * 1.0, 0.1, z); root.add(st); }
  }
  for (const [side, col, glow] of [[1, '#C84A3A', '#FF3A2A'], [-1, '#4FA36B', '#3AFF7A']] as const) {
    const l = card(rect(-0.2, -0.2, 0.2, 0.2), paper, lampPaint(col), { glowColor: glow });
    l.rotation.y = side * HALF_PI; l.position.set(side * (bw / 2 + 0.12), skid + bh * 0.35, 0.4); root.add(l); lights.push(l);
  }
  return { root, cls: 'helicopter', spinners, hinges, gear: null, gearHeight: skid, lights };
}

/* ------------------------------------------------------------------------------------------------------------ */
/* templates and instances                                                                                        */
/* ------------------------------------------------------------------------------------------------------------ */

const templates = new WeakMap<PaperTextures, Map<string, PlaneRig>>();

/** Mark every material under `root` as paper, so the game's material sweep leaves the printed cards (and their glow) alone. */
export function markPaper(root: THREE.Object3D): void {
  root.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of ([] as THREE.Material[]).concat(m)) x.userData.paper = true; });
}

/** The cached template of a class in a livery (built on first use). */
export function planeTemplate(cls: AircraftClass, prefix: string, paper: PaperTextures): PlaneRig {
  let m = templates.get(paper); if (!m) { m = new Map(); templates.set(paper, m); }
  const key = `${cls}:${prefix}`;
  let t = m.get(key);
  if (!t) {
    const lv = liveryFor(prefix);
    t = cls === 'helicopter' ? buildHelicopter(lv, paper) : buildFixedWing(cls, lv, paper);
    oneDrawPerCard(t.root, paper); // one draw a card unless `?cards=kit` (owner decision 1 of #210, #523)
    registerGlow(t.root);
    markPaper(t.root);
    m.set(key, t);
  }
  return t;
}

/** A live plane: its own transforms and springs over the template's shared geometry and materials. */
export class Plane {
  /** Position, yaw (heading) and pitch go here; the toy scale is inside. */
  readonly root = new THREE.Group();
  readonly cls: AircraftClass;
  /** Scale of this plane against its template (real wingspan over the modelled one, times AIR_SCALE). */
  readonly scale: number;
  /** The belly's height over the ground at this plane's scale, metres. */
  readonly gearHeight: number;
  readonly lights: THREE.Object3D[] = [];
  private readonly springs: FlapSpring[] = [];
  private readonly nodes: { h: Hinged; target: THREE.Object3D }[] = [];
  private readonly spin: PlaneRig['spinners'] = [];
  private readonly gearNode: THREE.Object3D | null;
  private goal = 0;
  private started = -1;
  private gearP = 1;
  private gearGoal = 1;

  constructor(readonly hex: string, cls: AircraftClass, prefix: string, wingspanM: number, paper: PaperTextures) {
    const t = planeTemplate(cls, prefix, paper);
    this.cls = cls;
    this.scale = (wingspanM * AIR_SCALE) / MODEL_SPAN_M[cls];
    const clone = t.root.clone(true);
    // the clone's twin of every template node: both trees have the same shape
    const twin = new Map<THREE.Object3D, THREE.Object3D>();
    const pair = (a: THREE.Object3D, b: THREE.Object3D) => { twin.set(a, b); a.children.forEach((c, i) => pair(c, b.children[i]!)); };
    pair(t.root, clone);
    clone.scale.setScalar(this.scale);
    this.root.add(clone);
    this.gearNode = t.gear ? twin.get(t.gear) ?? null : null;
    this.gearHeight = t.gearHeight * this.scale;
    for (const h of t.hinges) { this.nodes.push({ h, target: twin.get(h.node)! }); this.springs.push(new FlapSpring({ p: 0, size: 0.45 })); }
    for (const sp of t.spinners) this.spin.push({ node: twin.get(sp.node)!, axis: sp.axis, rate: sp.rate });
    for (const l of t.lights) this.lights.push(twin.get(l)!);
    this.pose(0, 0);
  }

  /** Stand the plane up (true) or fold it flat (false) from simulated time `at`. */
  setOpen(open: boolean, at: number): void {
    const goal = open ? 1 : 0;
    if (this.goal === goal && this.started >= 0) return;
    this.goal = goal; this.started = at;
  }
  get isOpen(): boolean { return this.goal === 1; }
  /** Every spring is at rest folded: a plane that left can be removed. */
  get folded(): boolean { return this.goal === 0 && this.springs.every((s) => s.p <= 0.001); }
  /** Every spring has settled standing. */
  get settled(): boolean { return this.goal === 1 && this.springs.every((s) => Math.abs(s.p - 1) < 0.002); }
  setGear(down: boolean): void { this.gearGoal = down ? 1 : 0; }

  /** Advance the springs by `dt` to simulated time `t`, spin the props, pose every hinge. */
  pose(dt: number, t: number): void {
    this.nodes.forEach((n, i) => {
      const s = this.springs[i]!;
      if (this.started >= 0 && t - this.started >= n.h.delay) s.set(this.goal);
      applyHinge(n.h, n.target, s.step(dt));
    });
    for (const sp of this.spin) { if (sp.axis === 'z') sp.node.rotation.z = t * sp.rate; else sp.node.rotation.y = t * sp.rate; }
    this.gearP += (this.gearGoal - this.gearP) * Math.min(1, dt * 3);
    if (this.gearNode) { this.gearNode.rotation.x = (1 - this.gearP) * HALF_PI; this.gearNode.visible = this.gearP > 0.03; }
  }
}
