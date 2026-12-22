/**
 * The flyers as paper: a pigeon (the hero's shape in Fly mode), a paraglider and the puffs of paper cloud that mark a
 * thermal. Each is a handful of printed cards on hinges (docs/paper-spec.md, TYPES and MOTION): the pigeon's two wings
 * are cards hinged at the shoulder and flap about them; the paraglider's canopy is three cards in an arch, its lines the
 * one thin element, printed as strips; a cloud puff is stepped scalloped flats like a nest of hills. Units are metres
 * at toy scale (a pigeon the length of the hero's torso); +Z forward, +Y up, +X the flyer's left.
 */
import * as THREE from 'three';
import { cardClips, makeCard, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { D, drawnPiece, mix, shade, type Ctx, type Draw, type Paint, type Pt } from '../paper/kit.ts';
import { registerGlow } from '../paper/glow.ts';
import { oneDrawPerCard } from '../paper/flatten.ts';
import { releasePrints } from '../paper/prints/replay.ts';
import { prints } from '../paper/prints/service.ts';
import { PALETTE } from '../paper/palette.ts';

const T = 0.03, EDGE = 0.025, PX = 120;
const LAYER = { depth: 0.3 };

type Piece = [Pt[], Paint];
const piece = (draw: Draw, w: number, h: number, name: string, res = 160): Piece => drawnPiece(draw, { w, h, name, res, simplify: 1.1, finish: false, layer: LAYER });

export interface Pose { card: (m: THREE.Mesh) => void }

/** A card hung on the group at a position: horizontal (lying), standing in the XY plane, or in the YZ plane (profile, +x forward). */
function card(parent: THREE.Object3D, p: Piece, paper: PaperTextures, name: string, o: { x?: number; y?: number; z?: number; kind: 'flat' | 'front' | 'profile'; seed: number; px?: number }): THREE.Mesh {
  const m = makeCard(p[0], { paint: p[1], paper, thickness: T, edgeWidth: EDGE, pxPerUnit: o.px ?? PX, seed: o.seed, back: 'mirror', folds: [], contact: { amount: 0, height: 0 } });
  m.name = name;
  if (o.kind === 'flat') m.rotation.x = Math.PI / 2;
  else if (o.kind === 'profile') m.rotation.y = -Math.PI / 2;
  m.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
  parent.add(m);
  return m;
}

/* ---------------------------------------------------------------------------------------------- the pigeon */

/** The wing's hinge x from the body's centre line, and how far the wing card rides above the back card. */
const SHOULDER_X = 0.22, WING_LIFT = 0.07;

const FEATHER = mix(PALETTE.rcc, PALETTE.flagBlue, 0.32);
const FEATHER_DARK = shade(FEATHER, -0.28);
const FEATHER_LIGHT = shade(FEATHER, 0.18);

/** Dorsal plan of the body: an oval back and a fanned tail, tail at v = 0 and the neck at the top. x -0.3..0.3, v 0..1.1. */
const dorsal = (): Piece => piece((g: Ctx, ink) => {
  g.fillStyle = ink(FEATHER_DARK); D.poly(g, [[-0.1, 0.34], [0.1, 0.34], [0.2, 0.0], [0.07, 0.04], [0, 0.0], [-0.07, 0.04], [-0.2, 0.0]]);
  g.fillStyle = ink(FEATHER); D.ell(g, 0, 0.66, 0.26, 0.4);
  g.fillStyle = ink(PALETTE.ink, 'print'); D.rect(g, -0.2, 0.06, 0.4, 0.05);
  g.fillStyle = ink(FEATHER_LIGHT); D.ell(g, 0, 0.62, 0.14, 0.22);
  g.fillStyle = ink(PALETTE.moss); D.ell(g, 0, 0.96, 0.15, 0.12);
  g.fillStyle = ink(PALETTE.flagBlue, 'print'); D.ell(g, 0, 0.94, 0.09, 0.06);
  g.fillStyle = ink(PALETTE.gilt, 'print'); D.rect(g, -0.1, 1.03, 0.2, 0.03);
}, 0.6, 1.1, 'pigeon dorsal');

/** The keel under the body, in profile: breast, belly, tail underside and two orange legs; +x forward, x -0.4..0.4, y 0..0.3. */
const keel = (): Piece => piece((g: Ctx, ink) => {
  g.fillStyle = ink(PALETTE.marigold); D.rect(g, -0.08, 0, 0.06, 0.12); D.rect(g, 0.1, 0, 0.06, 0.12);
  g.fillStyle = ink(FEATHER_LIGHT); D.poly(g, [[-0.4, 0.3], [0.38, 0.3], [0.36, 0.16], [0.24, 0.07], [0.0, 0.05], [-0.2, 0.09], [-0.38, 0.22]]);
  g.fillStyle = ink(FEATHER, 'print'); D.ell(g, 0.1, 0.2, 0.17, 0.06);
}, 0.8, 0.3, 'pigeon keel');

/** The head in profile (+x forward): a round head and a marigold-ringed eye (the beak is its own card). x -0.14..0.2, y 0..0.28. */
const headSide = (): Piece => piece((g: Ctx, ink) => {
  g.fillStyle = ink(FEATHER); D.ell(g, 0, 0.14, 0.14, 0.14);
  g.fillStyle = ink(PALETTE.moss); D.ell(g, -0.03, 0.075, 0.1, 0.06);
  g.fillStyle = ink(PALETTE.marigold, 'print'); D.ell(g, 0.05, 0.17, 0.045, 0.045);
  g.fillStyle = ink(PALETTE.ink, 'print'); D.ell(g, 0.055, 0.17, 0.02, 0.02);
}, 0.44, 0.28, 'pigeon head');

/** The beak, a flat wedge seen from above, its base at v = 0 where the head's profile card ends: a pale cere, an orange bill, a dark tip. x -0.1..0.1, v 0..0.32. */
const beakPiece = (): Piece => piece((g: Ctx, ink) => {
  g.fillStyle = ink(PALETTE.marigold); D.poly(g, [[-0.1, 0.0], [0.1, 0.0], [0.08, 0.17], [0.0, 0.32], [-0.08, 0.17]]);
  g.fillStyle = ink(PALETTE.plaster, 'print'); D.poly(g, [[-0.075, 0.0], [0.075, 0.0], [0.07, 0.09], [-0.07, 0.09]]);
  g.fillStyle = ink(PALETTE.ink, 'print'); D.poly(g, [[-0.04, 0.22], [0.04, 0.22], [0.0, 0.32]]);
}, 0.2, 0.32, 'pigeon beak', 120);

/** The crown, a flat oval laid on the top of the head so the head reads as a round form from above (the profile card alone is edge-on there): feather, a moss nape band, an eye each side. x -0.13..0.13, v 0..0.28 (nape to forehead). */
const crownPiece = (): Piece => piece((g: Ctx, ink) => {
  g.fillStyle = ink(FEATHER); D.ell(g, 0, 0.14, 0.13, 0.14);
  g.fillStyle = ink(PALETTE.moss); D.ell(g, 0, 0.07, 0.11, 0.06);
  g.fillStyle = ink(FEATHER_LIGHT, 'print'); D.ell(g, 0, 0.17, 0.06, 0.07);
  for (const s of [-1, 1]) { g.fillStyle = ink(PALETTE.marigold, 'print'); D.ell(g, s * 0.085, 0.2, 0.035, 0.035); g.fillStyle = ink(PALETTE.ink, 'print'); D.ell(g, s * 0.085, 0.205, 0.015, 0.015); }
}, 0.26, 0.28, 'pigeon crown', 120);

/** The head from behind or front: a round card behind the profile one (no eyes: the back of a head). */
const headBack = (): Piece => piece((g: Ctx, ink) => {
  g.fillStyle = ink(FEATHER); D.ell(g, 0, 0.14, 0.12, 0.14);
  g.fillStyle = ink(PALETTE.moss); D.ell(g, 0, 0.06, 0.1, 0.06);
}, 0.26, 0.28, 'pigeon head back');

/** One wing in plan (the right one; the left is its mirror): x 0..0.85 outward from the shoulder, v 0..0.62 front to back; the leading edge is at v = 0.62. */
const wingPiece = (side: 1 | -1): Piece => {
  // drawn about the card's centre: the root is at x = -0.45 (mirrored for the other wing) and the tip at +0.45
  const X = (x: number) => side * (x - 0.45);
  return piece((g: Ctx, ink) => {
    // primaries: a fan of dark flight feathers along the trailing edge, then lighter coverts, then the shoulder patch
    g.fillStyle = ink(FEATHER_DARK);
    D.poly(g, [[X(0.05), 0.5], [X(0.2), 0.04], [X(0.38), 0.0], [X(0.52), 0.02], [X(0.66), 0.0], [X(0.8), 0.06], [X(0.86), 0.22], [X(0.8), 0.38], [X(0.62), 0.5]].map(([x, y]) => [x, y] as Pt));
    g.fillStyle = ink(FEATHER); D.poly(g, [[X(0.02), 0.42], [X(0.2), 0.2], [X(0.45), 0.2], [X(0.72), 0.3], [X(0.76), 0.4], [X(0.6), 0.62], [X(0.3), 0.62], [X(0.02), 0.6]]);
    g.fillStyle = ink(FEATHER_LIGHT); D.poly(g, [[X(0.04), 0.46], [X(0.3), 0.36], [X(0.58), 0.44], [X(0.5), 0.58], [X(0.18), 0.6], [X(0.04), 0.58]]);
    g.fillStyle = ink(PALETTE.ink, 'print'); D.rect(g, side > 0 ? -0.25 : -0.05, 0.31, 0.3, 0.035); D.rect(g, side > 0 ? -0.23 : -0.07, 0.22, 0.3, 0.035);
    g.fillStyle = ink(PALETTE.gilt, 'print'); for (let i = 0; i < 4; i++) D.ell(g, X(0.12 + i * 0.16), 0.52, 0.022, 0.022);
  }, 0.9, 0.64, `pigeon wing ${side > 0 ? 'left' : 'right'}`);
};

export interface PigeonRig {
  group: THREE.Group;
  /** Pose the wings: the angle of the left wing about its shoulder hinge, radians (+ up); the right takes the mirror. */
  setWing(angle: number): void;
  /** Bank (roll about the heading) and pitch of the whole bird, radians. */
  setAttitude(bank: number, pitch: number): void;
  /** Card pairs cutting into each other in the pose now. */
  clips(): { a: string; b: string; kind: string; depth: number }[];
  cards: THREE.Mesh[];
}

const pigeonTemplates = new WeakMap<PaperTextures, THREE.Group>();

function buildPigeonTemplate(paper: PaperTextures): THREE.Group {
  const group = new THREE.Group(); group.name = 'pigeon';
  const body = new THREE.Group(); body.name = 'pigeon-body'; group.add(body);
  const base = 0.12;
  // the back lies above the keel: the keel's top sits a card's thickness and a gap below it
  card(body, keel(), paper, 'pigeon keel', { kind: 'profile', y: base, z: 0.0, seed: 301 });
  card(body, dorsal(), paper, 'pigeon back', { kind: 'flat', y: base + 0.3 + 0.03, z: -0.62, seed: 302 });
  const neck = new THREE.Group(); neck.name = 'pigeon-neck'; neck.position.set(0, base + 0.3 + 0.03 + 0.03, 0.3); body.add(neck);
  // the round back of the head stands first; the profile card stands in front of it, so the two never cross
  card(neck, headBack(), paper, 'pigeon head back', { kind: 'front', y: 0, z: 0, seed: 304, px: 150 });
  card(neck, headSide(), paper, 'pigeon head side', { kind: 'profile', y: 0, z: 0.03 + 0.14 + 0.02, seed: 303, px: 150 });
  // the crown lies on the head, so from above it is a round form; the beak is a flat wedge at the crown's level, pitched down a little at the tip, its base meeting the crown's front edge
  card(neck, crownPiece(), paper, 'pigeon crown', { kind: 'flat', y: 0.32, z: -0.12, seed: 306, px: 150 });
  const beak = card(neck, beakPiece(), paper, 'pigeon beak', { kind: 'flat', y: 0.32, z: 0.175, seed: 305, px: 150 });
  beak.rotation.x = Math.PI / 2 + 0.15;
  for (const side of [1, -1] as const) {
    const w = new THREE.Group(); w.name = `pigeon shoulder ${side > 0 ? 'left' : 'right'}`;
    // the shoulder sits inside the back's edge and the wing card a card's thickness above it, so the root tucks over the back
    w.position.set(side * SHOULDER_X, base + 0.3 + 0.03 + WING_LIFT, -0.1);
    // the wing card lies in the shoulder's frame: root at the hinge, leading edge forward
    card(w, wingPiece(side), paper, `pigeon wing ${side > 0 ? 'left' : 'right'}`, { kind: 'flat', x: side * 0.45, y: 0, z: -0.4, seed: 310 + (side > 0 ? 0 : 1) });
    body.add(w);
  }
  registerGlow(group);
  return group;
}

/** The printed template of the pigeon (built once per paper). */
export function pigeonTemplateOf(paper: PaperTextures): THREE.Group {
  let template = pigeonTemplates.get(paper);
  if (!template) { template = buildPigeonTemplate(paper); oneDrawPerCard(template, paper); pigeonTemplates.set(paper, template); } // one draw a card unless `?cards=kit` (owner decision 1 of #210, #523)
  return template;
}

/** Build the pigeon's template with its cards printed in the print worker where there is one (the main thread only assembles them). */
export async function preparePigeon(paper: PaperTextures): Promise<void> {
  if (pigeonTemplates.has(paper)) return;
  const records = await prints.prepare({ kind: 'pigeon' });
  if (pigeonTemplates.has(paper)) { if (records) releasePrints(records); return; }
  if (records) prints.replay(records, () => pigeonTemplateOf(paper)); else pigeonTemplateOf(paper);
}

/** A pigeon: eight cards (back, keel, two head cards, a crown, a beak, two wings) with the wings on shoulder hinges. A clone of one printed template per paper: it shares geometry and prints. Origin under the feet, facing +Z. */
export function createPigeon(paper: PaperTextures): PigeonRig {
  const template = pigeonTemplateOf(paper);
  const group = template.clone(true);
  const body = group.getObjectByName('pigeon-body')!;
  const wings = [group.getObjectByName('pigeon shoulder left')!, group.getObjectByName('pigeon shoulder right')!];
  const cards: THREE.Mesh[] = []; group.traverse((o) => { if ((o as THREE.Mesh).isMesh) cards.push(o as THREE.Mesh); });
  const rig: PigeonRig = {
    group, cards,
    setWing(a) { wings[0]!.rotation.z = a; wings[1]!.rotation.z = -a; },
    setAttitude(bank, pitch) { body.rotation.set(-pitch, 0, bank, 'YXZ'); },
    clips() { group.updateMatrixWorld(true); return cardClips(group); },
  };
  rig.setWing(0.2);
  return rig;
}

/* ------------------------------------------------------------------------------------------------ the paraglider */

const PANEL_IN = 1.74, PANEL_OUT = 3.4;
const CANOPY = [PALETTE.marigold, PALETTE.brick, PALETTE.plaster, PALETTE.flagBlue];

/** A canopy panel in plan: x across the span, v from the trailing edge (0) to the leading edge, cells in stripes of the livery. */
const canopyPanel = (x0: number, x1: number, chord: number, sweep: number, seed: number, name: string): Piece => {
  const w = x1 - x0;
  return piece((g: Ctx, ink) => {
    const rnd = (i: number) => CANOPY[(i + seed) % CANOPY.length]!;
    // the plan: a swept leading edge (curved back toward the tips) and a scalloped trailing edge
    const lead = (x: number) => chord - sweep * ((Math.abs(x) / 3.5) ** 2);
    const cells = Math.max(2, Math.round(w / 0.42));
    g.fillStyle = ink(shade(PALETTE.plaster, -0.12));
    D.poly(g, [[-w / 2, 0.12], [w / 2, 0.12], [w / 2, lead(x1)], [-w / 2, lead(x0)]].map(([x, y], i) => [x, i < 2 ? y : (i === 2 ? lead(x1) : lead(x0))] as Pt));
    for (let i = 0; i < cells; i++) {
      const a = -w / 2 + (i * w) / cells, b = -w / 2 + ((i + 1) * w) / cells;
      g.fillStyle = ink(rnd(i + Math.round(x0 * 2)));
      D.poly(g, [[a + 0.03, 0.14], [b - 0.03, 0.14], [b - 0.03, lead(x0 + (i + 1) * w / cells) - 0.14], [a + 0.03, lead(x0 + i * w / cells) - 0.14]]);
    }
    g.fillStyle = ink(PALETTE.ink); D.poly(g, [[-w / 2, 0.0], [w / 2, 0.0], [w / 2, 0.14], [-w / 2, 0.14]]);
    g.fillStyle = ink(PALETTE.ink, 'print'); for (let i = 1; i < cells; i++) D.rect(g, -w / 2 + (i * w) / cells - 0.012, 0.22, 0.024, chord - 0.5);
    g.fillStyle = ink(PALETTE.brickDeep); D.poly(g, [[-w / 2, lead(x0) - 0.14], [w / 2, lead(x1) - 0.14], [w / 2, lead(x1)], [-w / 2, lead(x0)]]);
    g.fillStyle = ink(PALETTE.gilt, 'print'); D.ell(g, 0, chord * 0.5, 0.07, 0.07);
  }, w, chord, name, 110);
};

/** Suspension lines: from two points on the canopy each side down to a spreader bar above the pilot's head, then a riser down either side of him: thin printed strips, one cut. y 0 at the harness. */
const lineFan = (spread: number, top: number, bar: number, name: string): Piece => piece((g: Ctx, ink) => {
  const lw = 0.07, rx = 0.64;
  g.fillStyle = ink(PALETTE.ink);
  for (const s of [-1, 1]) {
    for (const from of [s * spread, s * spread * 0.5]) D.poly(g, [[from - lw, top], [from + lw, top], [s * rx + lw, bar], [s * rx - lw, bar]]);
    D.poly(g, [[s * rx - lw, bar + 0.05], [s * rx + lw, bar + 0.05], [s * rx + lw, 0.08], [s * rx - lw, 0.08]]);
  }
  g.fillStyle = ink(PALETTE.timber); D.rect(g, -rx - lw, bar, 2 * rx + 2 * lw, 0.1);
  g.fillStyle = ink(PALETTE.gilt); for (const s of [-1, 1]) D.rect(g, s * rx - 0.1, 0.0, 0.2, 0.1);
}, 2 * spread + 0.2, top, name, 100);

export interface GliderRig {
  group: THREE.Group;
  /** The seat node: seat the hero here (Character.setDriving(seatFrame, seat, 'car')). */
  seatFrame: THREE.Object3D;
  /** Roll the whole rig (bank) and trim the canopy's anhedral for the turn: bank in radians. */
  setBank(bank: number): void;
  clips(): { a: string; b: string; kind: string; depth: number }[];
  /** Where the seated pilot's seat node is (the point under his hips), in the group's frame. */
  seat: THREE.Vector3;
}

export const GLIDER_LINE_M = 4.4;

/** Build a paraglider: a canopy of three cards in an arch above two line fans and a seated paper pilot. Origin at the harness seat. */
export function createParaglider(paper: PaperTextures): GliderRig {
  const group = new THREE.Group(); group.name = 'paraglider';
  const rig = new THREE.Group(); rig.name = 'glider-roll'; group.add(rig);
  const top = GLIDER_LINE_M;
  const chord = 2.3;
  const canopy = new THREE.Group(); canopy.name = 'canopy'; canopy.position.set(0, top, -0.95); rig.add(canopy);
  const centre = card(canopy, canopyPanel(-1.7, 1.7, chord, 0.45, 0, 'canopy centre'), paper, 'canopy centre', { kind: 'flat', z: -chord / 2 + 0.2, seed: 401, px: 90 });
  void centre;
  for (const side of [1, -1] as const) {
    const hingeG = new THREE.Group(); hingeG.name = `canopy ${side > 0 ? 'left' : 'right'} hinge`; hingeG.position.set(side * PANEL_IN, 0, 0); hingeG.rotation.z = -side * 0.42;
    const x0 = side > 0 ? PANEL_IN : -PANEL_OUT, x1 = side > 0 ? PANEL_OUT : -PANEL_IN;
    card(hingeG, canopyPanel(x0, x1, chord, 0.45, side > 0 ? 1 : 2, `canopy ${side > 0 ? 'left' : 'right'} panel`), paper, `canopy ${side > 0 ? 'left' : 'right'} panel`, { kind: 'flat', x: side * (PANEL_OUT - PANEL_IN) / 2, z: -chord / 2 + 0.2, seed: 402 + (side > 0 ? 0 : 1), px: 90 });
    canopy.add(hingeG);
  }
  const fanSpread = 1.5;
  for (const [i, z] of [-0.75, -1.05].entries()) card(rig, lineFan(fanSpread, top - 0.05, 2.25, `line fan ${i}`), paper, `line fan ${i}`, { kind: 'front', y: 0.0, z, seed: 410 + i, px: 100 });
  const seat = new THREE.Vector3(0, 0.02, 0.0);
  // a harness seat card under the pilot
  card(rig, piece((g: Ctx, ink) => { g.fillStyle = ink(PALETTE.timber); D.rect(g, -0.3, 0, 0.6, 0.65, 0.05); g.fillStyle = ink(PALETTE.marigold); D.rect(g, -0.3, 0.55, 0.6, 0.1); }, 0.6, 0.65, 'harness'), paper, 'harness seat', { kind: 'flat', y: -0.02, z: -0.25, seed: 420 });
  const seatFrame = new THREE.Object3D(); seatFrame.name = 'seatFrame'; seatFrame.position.copy(seat); rig.add(seatFrame);
  registerGlow(group);
  return {
    group, seatFrame, seat,
    setBank(bank) { rig.rotation.z = bank; },
    clips() { group.updateMatrixWorld(true); return cardClips(group); },
  };
}

/* ------------------------------------------------------------------------------------------------ cloud puffs */

/** A scalloped disc outline (a lobed cloud layer): `lobes` bumps of radius r round a ring of radius R. */
function cloudOutline(R: number, lobes: number, seed: number): Pt[] {
  const pts: Pt[] = [];
  const n = lobes * 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const bump = 0.78 + 0.22 * Math.abs(Math.sin((a * lobes) / 2 + seed));
    pts.push([Math.cos(a) * R * bump, Math.sin(a) * R * bump]);
  }
  return pts;
}

export interface CloudRig { group: THREE.Group; layers: number }

/** A paper cloud puff: four scalloped flats stepped up in value like nested hills, the cream top catching the light. Origin at the underside. */
export function createCloudPuff(paper: PaperTextures, seed: number, radius = 26): CloudRig {
  const group = new THREE.Group(); group.name = 'cloud-puff';
  const tones = [mix(PALETTE.plaster, PALETTE.flagBlue, 0.4), mix(PALETTE.plaster, PALETTE.flagBlue, 0.2), mix(PALETTE.plaster, '#FFFFFF', 0.3), mix(PALETTE.plaster, '#FFFFFF', 0.62)];
  const rnd = (k: number) => { let h = Math.imul(seed + k * 7919, 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  tones.forEach((tone, i) => {
    const R = radius * (1 - i * 0.2);
    const pts = cloudOutline(R, 5 + (i % 2), rnd(i) * 6);
    const paint: Paint = (P) => {
      P.fill(tone);
      P.layer(cloudOutline(R * 0.78, 5, rnd(i + 9) * 6), shade(tone, 0.07), { rim: 0.5, depth: 0.6 });
      P.layer(cloudOutline(R * 0.4, 4, rnd(i + 17) * 6), shade(tone, 0.12), { rim: 0.4, depth: 0.5 });
      P.felt(0.25);
    };
    const m = makeCard(pts, { paint, paper, thickness: 0.5, edgeWidth: 0.25, pxPerUnit: 8, seed: seed + i, back: 'mirror', folds: [], contact: { amount: 0, height: 0 } });
    m.rotation.x = Math.PI / 2; m.position.set((rnd(i + 30) - 0.5) * radius * 0.25, i * 4.2, (rnd(i + 40) - 0.5) * radius * 0.25);
    m.name = `cloud layer ${i}`;
    group.add(m);
  });
  return { group, layers: tones.length };
}

/** A thermal's cloud: a main puff with two smaller ones tucked beside it at slightly different heights, so the bank reads as a cloud and not one big disc. Origin at the main puff's underside. */
export function createCloudBank(paper: PaperTextures, seed: number, radius = 18): CloudRig {
  const group = new THREE.Group(); group.name = 'cloud-bank';
  const main = createCloudPuff(paper, seed, radius);
  group.add(main.group);
  const side: [number, number, number, number][] = [[0.95, 0.35, 0.55, -2.5], [-0.8, -0.55, 0.42, 1.5]];
  side.forEach(([dx, dz, k, dy], i) => {
    const p = createCloudPuff(paper, seed + 101 * (i + 1), radius * k);
    p.group.position.set(dx * radius, dy, dz * radius);
    group.add(p.group);
  });
  return { group, layers: main.layers * 3 };
}
