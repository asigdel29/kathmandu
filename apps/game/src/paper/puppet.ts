/**
 * Paper puppets: the hero, the pedestrians and the drivers, built as small 3D models of printed cards on hinges, the
 * way a paper doll is built so that no card ever cuts into another, standing, mid-stride or seated:
 *
 *   - parts that overlap sit in their own layers (the topi in front of the face, the face in front of the coat, the
 *     legs a layer behind the hem, deeper than the hem's overlap times the sine of the widest swing);
 *   - every part is a T: a frontal card and a profile card standing right BEHIND it (a cross puts an edge through
 *     the face), in a slightly different tone;
 *   - limbs hang beside the body, their pivots just outside the coat's edge; the two legs never overlap;
 *   - profile cards that share the centre plane never overlap (the head's is trimmed between the collar and the hat).
 *
 * Tree (the names are how a clone finds its rig again):
 *   group                     origin on the ground under the feet, faces +Z; yaw it to turn
 *     figure                  the person's height factor (a fixed scale, never animated)
 *       rig                   bob, lean, and the seat lift
 *         upper               torso, head, headgear, bag and arms; lifted clear of the legs when seated
 *           arm-0 / arm-1     shoulder pivots, rotation.x = swing
 *         hip-0 / hip-1       hip pivots: rotation.z = splay (astride), child `swing-i`.rotation.x = swing
 *
 * Every limb angle is a function of the distance walked (gait.ts), never of time.
 */
import * as THREE from 'three';
import { flattenCards } from './flatten.ts';
import { shrinkPrints } from './phonePrints.ts';
import { cardClips, makeCard, type PaperTextures } from './lib/paperkit-3d.js';
import * as F from './figures.ts';
import type { Piece } from './figures.ts';
import { advanceGait, legAngle, newGait, strideLength, type GaitState } from './gait.ts';
import { releasePrints } from './prints/replay.ts';
import { prints } from './prints/service.ts';

export type PuppetKind = 'hero' | 'kurta' | 'jeans' | 'school' | 'sari' | 'rider';
/** How a seated figure sits: legs forward in a car, astride on a motorbike. */
export type Seat = 'car' | 'bike';
export interface PuppetOpts {
  /** Torso, head, headgear and the two arm cards only (a driver seen over a door): no legs, no bag. */
  bust?: boolean;
  /** Seeds the small per-person variation (height +-4 %). */
  seed?: number;
}

/** Hips of a seated figure above the point under them, and how far the legs reach forward of it (metres, hero size). */
export const SEATED_HIP_M = 0.34;
export const SEATED_REACH_M = 0.62;

export interface Puppet {
  readonly kind: PuppetKind;
  /** Origin on the ground under the feet, faces +Z; the hero is 1.7 m tall. Yaw it to turn. */
  readonly group: THREE.Group;
  readonly height: number;
  /** Gait phase in radians: advances with distance walked (moved / stride x pi), never with time. Settable (a person's random start). */
  phase: number;
  /** Walking amount 0 (standing) .. 1 (walking), eased toward the speed. */
  readonly gait: number;
  /** Advance by `moved` metres really covered; `dt` eases the walking amount toward the speed. */
  step(moved: number, dt: number, speed: number): void;
  /** The same advance with no hinge set: a figure nobody sees this frame keeps its stride and costs no pose. `pose` sets the hinges when it is seen. */
  advance(moved: number, dt: number, speed: number): void;
  /** Set every hinge from the gait as it stands now (after `advance`). */
  pose(): void;
  /** Fold to a seated pose (hinge rotations, the torso lifted on its hips), or null to stand again. */
  setSeat(seat: Seat | null): void;
  /** 0 on the ground .. 1 at the top of a jump (arms up, legs kicked back). */
  setAir(amount: number): void;
  /** 0 arm down .. 1 one arm raised overhead and swaying (a person hailing a taxi); `phase` (radians) swings it. Standing figures only. */
  setWave(amount: number, phase?: number): void;
  /** Pose the limbs at a gait phase and walking amount directly (used by the clip check and the tests). */
  poseAt(phase: number, gait: number): void;
  /** Card pairs cutting into each other in the pose now (the kit's cardClips), read from the figure card by card: the drawn figure's cards are joined by hinge. */
  clips(): { a: string; b: string; kind: string; depth: number }[];
  /** The names of the cards the figure is built from, in the order they were made. */
  cardNames(): string[];
}

/* ------------------------------------------------------------------------------------------------------- */
/* constants                                                                                                  */
/* ------------------------------------------------------------------------------------------------------- */

/** Card thickness, the air between layers, the gap beside a neighbour (metres at the hero's 1.7 m). */
const T = 0.025, GAP = 0.015, SIDE = 0.012;
const EDGE = 0.02;
/** Print resolution, pixels per metre. */
const PX = 210;
/** A profile card: its +x points forward (+z). */
const PROFILE = -Math.PI / 2;
/** Widest leg swing (radians) at full size; the swing gain of a long drape scales it down. */
const LEG_MAX = 0.62;
const ARM_GAIN = 0.7;
/** Forward lean (radians) and the bob (metres) at a full walk: calm, the critics halved them. */
const LEAN = 0.045, BOB = 0.016;
const { hipY: HIP_Y, topY: TOP_Y, shoulderY: SHOULDER_Y, headY: HEAD_Y, hatY: HAT_Y, legLen: LEG_LEN, armLen: ARM_LEN, torsoW: TORSO_W } = F.BODY;
const HIP_X = 0.115;
/** Seated: arms forward to the wheel, legs forward (nearly flat), the splay of a rider's knees. */
const SEAT_ARM = -1.05, SEAT_LEG = -1.45, BIKE_LEG = -1.0, BIKE_SPLAY = 0.34, BIKE_ARM = -0.85;
/** Jump: arms up and forward, legs kicked back. */
const AIR_ARM = -2.5, AIR_LEG = 0.5;
/** Wave: one arm straight up in its own plane (so it stays clear of the face card in front of it), swaying outward from the head by up to this much (radians), never inward through the face and headgear. */
const WAVE_ARM = -Math.PI, WAVE_SWAY = 0.3;

type Pt = [number, number];

/** Keep the part of a closed outline inside [x0, x1] x [y0, y1] (Sutherland-Hodgman against four lines). */
function clipRect(pts: Pt[], x0: number, x1: number, y0: number, y1: number): Pt[] {
  let poly = pts;
  const lines: [number, number, number][] = [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]; // [axis, value, keep side]
  for (const [k, v, s] of lines) {
    const out: Pt[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      const ok = (p: Pt) => s * (p[k]! - v) >= 0;
      if (ok(a)) out.push(a);
      if (ok(a) !== ok(b)) { const t = (v - a[k]!) / (b[k]! - a[k]!); out.push(k === 0 ? [v, a[1] + (b[1] - a[1]) * t] : [a[0] + (b[0] - a[0]) * t, v]); }
    });
    poly = out;
  }
  return poly;
}

const ext = ([pts]: Piece) => pts.reduce((e, [x, y]) => ({ x0: Math.min(e.x0, x), x1: Math.max(e.x1, x), y0: Math.min(e.y0, y), y1: Math.max(e.y1, y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });

/** The stride (m per footfall) of a puppet: the person's own, never wider than its legs can swing. */
export function puppetStride(speed: number, legLen: number, swingGain: number): number {
  return Math.min(strideLength(speed, legLen) * swingGain, 2 * legLen * Math.sin(LEG_MAX * swingGain));
}

/* ------------------------------------------------------------------------------------------------------- */
/* building a template                                                                                        */
/* ------------------------------------------------------------------------------------------------------- */

interface Template {
  root: THREE.Group; spec: F.FigureSpec; bust: boolean; upperLift: number;
  /** The figure card by card, as it was built (a copy taken before the cards were joined): what the clip check reads. Never drawn. */
  cards?: THREE.Group;
}

const templates = new WeakMap<PaperTextures, Map<string, Template>>();

function buildTemplate(kind: PuppetKind, paper: PaperTextures, bust: boolean): Template {
  const s = F.SPECS[kind];
  const root = new THREE.Group(); root.name = `puppet-${kind}`;
  const figure = new THREE.Group(); figure.name = 'figure'; root.add(figure);
  const rig = new THREE.Group(); rig.name = 'rig'; figure.add(rig);
  const upper = new THREE.Group(); upper.name = 'upper'; rig.add(upper);
  let seed = 100 + Object.keys(F.SPECS).indexOf(kind) * 40;
  const name = (n: string) => `${kind} ${n}`;
  const card = (piece: Piece, n: string, o: { x?: number; y?: number; z?: number; ry?: number; parent?: THREE.Object3D; back?: 'mirror' | ((P: never) => void); cut?: Pt[] | null } = {}) => {
    const m = makeCard(piece[0], { paint: piece[1], paper, thickness: T, edgeWidth: EDGE, pxPerUnit: PX, seed: seed++, back: (o.back ?? 'mirror') as 'mirror', folds: [], contact: { amount: 0, height: 0 }, geomPts: o.cut ?? null });
    m.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0); m.rotation.y = o.ry ?? 0; m.name = name(n);
    (o.parent ?? upper).add(m);
    return m;
  };
  /** A profile card's centre z so its front edge (its outline's +x) stays a gap behind a plane at z0. */
  const behind = (piece: Piece, z0: number, half = T / 2) => z0 - half - GAP - ext(piece).x1;
  /** The rear edge (z) of a profile card centred at zc. */
  const rear = (piece: Piece, zc: number) => zc + ext(piece).x0;

  const hemY = s.hemY, h = TOP_Y - hemY;
  const Z_TORSO = 0, Z_FACE = T + GAP, Z_HAT = Z_FACE + T + GAP;

  // the torso: the coat front (its back printed on the card's other face) with its side card behind it
  const torsoF = F.torsoFront(s);
  card(torsoF, 'torso', { y: hemY, z: Z_TORSO, back: F.torsoBack(s) as never });
  const torsoS = F.torsoSide(s);
  const torsoSZ = behind(torsoS, Z_TORSO);
  // the torso's side card is kept shallow (a profile standing far behind its front card shows over the shoulders)
  card(torsoS, 'torso side', { y: hemY, z: torsoSZ, ry: PROFILE, cut: clipRect(torsoS[0], -0.02, 9, -9, 99) });

  // the head: a face in front of the coat (hair printed on its back), its profile behind, trimmed to the band between
  // the collar and the headgear's brim so it shares the centre plane with neither the torso's side nor the hat's
  const hat = F.hatFront(s), hatS = F.hatSide(s);
  card(F.faceFront(s), 'face', { y: HEAD_Y, z: Z_FACE, back: F.headBack(s) as never });
  const headS = F.headSide(s);
  const headSZ = behind(headS, Z_FACE);
  // a profile card seen from above and in front stands up behind its front card, so its top is kept below the front card's
  // top and its depth short: no stick rises over the silhouette
  const headTop = (hat ? HAT_Y - GAP - HEAD_Y - 0.06 : 0.31);
  card(headS, 'head side', { y: HEAD_Y, z: headSZ, ry: PROFILE, cut: clipRect(headS[0], -0.04, 9, TOP_Y + GAP - HEAD_Y, headTop) });
  if (hat) card(hat, 'headgear', { y: HAT_Y, z: Z_HAT });
  if (hatS) card(hatS, 'headgear side', { y: HAT_Y, z: behind(hatS, Z_FACE), ry: PROFILE, cut: clipRect(hatS[0], 0.06, 9, -9, 0.17) });

  // arms: a frontal and a profile card each, from shoulder pivots just outside the coat (a swinging arm never sweeps
  // through the body); the profile card behind
  const armX = TORSO_W / 2 + 0.07 + SIDE;
  const arms = [1, -1].map((side, i) => {
    const pivot = new THREE.Group(); pivot.name = `arm-${i}`; pivot.position.set(side * armX, SHOULDER_Y, Z_TORSO);
    upper.add(pivot);
    const front = F.armFront(s, false), prof = F.armFront(s, true);
    card(front, `arm ${i}`, { y: -ARM_LEN, parent: pivot });
    card(prof, `arm ${i} side`, { y: -ARM_LEN, z: behind(prof, 0), ry: PROFILE, parent: pivot, cut: clipRect(prof[0], -9, 9, -9, ARM_LEN - 0.17) });
    return pivot;
  });

  // a pack on the back: its side card right behind the torso's, its own card behind both
  const bagF = bust ? null : F.bagFront(s), bagS = bust ? null : F.bagSide(s);
  if (bagF && bagS && s.bag) {
    // hung high enough that the legs' profile cards, swinging up behind the hip, pass under it
    const bagY = HIP_Y + 0.2;
    const bagSZ = torsoSZ - 0.02 - GAP - ext(bagS).x1;
    card(bagS, 'bag side', { y: bagY, z: bagSZ, ry: PROFILE });
    card(bagF, 'bag', { y: bagY, z: rear(bagS, bagSZ) - GAP - T / 2 });
  }

  // legs: a frontal and a profile card per leg from hip pivots set apart, a layer behind the hem and deeper than the
  // hem's overlap sweeps through when they swing
  const gain = s.swingGain;
  const overlap = Math.max(0, HIP_Y - hemY);
  const zLeg = -(T + GAP + overlap * Math.sin(LEG_MAX * gain) + 0.01);
  if (!bust) {
    [1, -1].forEach((side, i) => {
      const hip = new THREE.Group(); hip.name = `hip-${i}`; hip.position.set(side * HIP_X, HIP_Y, zLeg);
      const sw = new THREE.Group(); sw.name = `swing-${i}`; hip.add(sw);
      rig.add(hip);
      const front = F.legFront(s, side), prof = F.legSide(s);
      card(front, `leg ${i}`, { y: -LEG_LEN, parent: sw });
      card(prof, `leg ${i} side`, { y: -LEG_LEN, z: behind(prof, 0), ry: PROFILE, parent: sw });
    });
  }
  void arms;
  figure.scale.setScalar(s.scale);
  // seated, the torso's hem rides a card's thickness and a gap over the legs' plane
  const upperLift = Math.max(0, HIP_Y + 0.05 - hemY);
  root.userData.zLeg = zLeg;
  return { root, spec: s, bust, upperLift };
}

function templateOf(kind: PuppetKind, paper: PaperTextures, bust: boolean): Template {
  let m = templates.get(paper);
  if (!m) { m = new Map(); templates.set(paper, m); }
  const key = `${kind}:${bust ? 'bust' : 'full'}`;
  let t = m.get(key);
  if (!t) { t = buildTemplate(kind, paper, bust); m.set(key, t); }
  return t;
}

/** Build a kind's template (its printed cards) without making a puppet: what the print worker runs. */
export function buildPuppetTemplate(kind: PuppetKind, paper: PaperTextures, bust: boolean): void { templateOf(kind, paper, bust); }

/** Whether a kind's template is built (making a puppet of it then costs a clone, no printing). */
export function hasPuppetTemplate(kind: PuppetKind, paper: PaperTextures, bust = false): boolean {
  return templates.get(paper)?.has(`${kind}:${bust ? 'bust' : 'full'}`) ?? false;
}

/** Build a kind's template, its cards printed by the print worker where there is one. */
export async function preparePuppet(kind: PuppetKind, paper: PaperTextures, bust = false): Promise<void> {
  if (hasPuppetTemplate(kind, paper, bust)) return;
  const records = await prints.prepare({ kind: 'puppet', puppet: kind, bust });
  if (hasPuppetTemplate(kind, paper, bust)) { if (records) releasePrints(records); return; }
  if (records) prints.replay(records, () => templateOf(kind, paper, bust)); else templateOf(kind, paper, bust);
  joinTemplate(kind, templateOf(kind, paper, bust), paper); // here, ahead of the first figure, so making one costs a clone
}

/** Turn a hinge about x, or about z, to an angle; a hinge already there is not written (each write of an angle works its quaternion out again). */
function turnX(hinge: THREE.Object3D, angle: number): void { if (hinge.rotation.x !== angle) hinge.rotation.x = angle; }
function turnZ(hinge: THREE.Object3D, angle: number): void { if (hinge.rotation.z !== angle) hinge.rotation.z = angle; }

/** A cheap deterministic number in [0, 1) from a seed. */
function unit(seed: number): number {
  let x = Math.imul(seed | 0, 0x9e3779b1) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 2 ** 32;
}

/**
 * Put every card of a template on one sheet and join the cards that hang on the same hinge into one mesh: the torso, the head,
 * the headgear and the bag never move against each other, nor do the two cards of an arm or of a leg. A figure is then five
 * draws in a pass (three for a bust), not one for each of its sixteen cards. Done where a figure is made or prepared for the
 * scene, not where the print worker builds the template. A copy of the cards is kept for the clip check.
 */
function joinTemplate(kind: PuppetKind, t: Template, paper: PaperTextures): void {
  t.cards ??= t.root.clone(true);
  const sheet = flattenCards(t.root, paper, { joinUnder: (card) => card.parent });
  if (kind !== 'hero') shrinkPrints(sheet); // the player's own figure fills the screen when the camera is close
}

export function createPuppet(kind: PuppetKind, paper: PaperTextures, opts: PuppetOpts = {}): Puppet {
  const bust = opts.bust === true;
  const t = templateOf(kind, paper, bust);
  joinTemplate(kind, t, paper);
  return rig(kind, t, t.root.clone(true), opts, () => rig(kind, t, t.cards!.clone(true), opts));
}

/** What a puppet holds between frames: a second rig set to the same is in the same pose. */
interface Pose { phase: number; gait: number; seat: Seat | null; air: number; wave: number; wavePhase: number; stride: number }
type Rigged = Puppet & { /** Take the pose another rig of the same figure holds. */ take(pose: Pose): void };

/**
 * A puppet over one copy of a template's hinges. `byCard`: makes the same figure card by card. The clip check poses that one
 * as this one stands and reads its cards (the drawn figure's cards are joined, so there is nothing to compare in it).
 */
function rig(kind: PuppetKind, t: Template, group: THREE.Group, opts: PuppetOpts, byCard?: () => Rigged): Rigged {
  const bust = t.bust;
  let cards: Rigged | undefined;
  const s = t.spec;
  const figure = group.getObjectByName('figure')!;
  const rig = group.getObjectByName('rig')!;
  const upper = group.getObjectByName('upper')!;
  const arms = [0, 1].map((i) => group.getObjectByName(`arm-${i}`)!);
  const hips = bust ? [] : [0, 1].map((i) => group.getObjectByName(`hip-${i}`)!);
  const swings = bust ? [] : [0, 1].map((i) => group.getObjectByName(`swing-${i}`)!);
  const k = 1 + (unit(opts.seed ?? 0) - 0.5) * 0.08;
  const scale = s.scale * (opts.seed === undefined ? 1 : k);
  figure.scale.setScalar(scale);
  const height = 1.7 * scale;
  const state: GaitState = newGait(0);
  let seat: Seat | null = null;
  let air = 0;
  let wave = 0, wavePhase = 0;
  let stride = puppetStride(1, LEG_LEN, s.swingGain);

  /** Set every hinge from the gait state, the seat and the air amount. A hinge that already stands at its angle is left alone: a write turns the angle into a quaternion again. */
  const apply = (phase: number, gait: number) => {
    const g = seat ? 0 : gait;
    const legR = legAngle(phase, g, stride, LEG_LEN) * (1 - air);
    const legL = legAngle(phase + Math.PI, g, stride, LEG_LEN) * (1 - air);
    const a = air;
    // forward (+ angle) is a negative rotation about x; the arms swing opposite the legs
    const legSeat = seat === 'car' ? SEAT_LEG : seat === 'bike' ? BIKE_LEG : 0;
    const armSeat = seat === 'car' ? SEAT_ARM : seat === 'bike' ? BIKE_ARM : 0;
    if (!bust) {
      turnX(swings[0]!, -legR + legSeat + a * AIR_LEG);
      turnX(swings[1]!, -legL + legSeat + a * AIR_LEG);
      turnZ(hips[0]!, seat === 'bike' ? BIKE_SPLAY : 0);
      turnZ(hips[1]!, seat === 'bike' ? -BIKE_SPLAY : 0);
    }
    turnX(arms[0]!, legR * ARM_GAIN + armSeat + a * AIR_ARM);
    // a raised arm replaces the swing of the second arm, in the same hinge (rotation about the shoulder, then a sway in the card's plane)
    const arm1 = legL * ARM_GAIN + armSeat + a * AIR_ARM;
    turnX(arms[1]!, wave > 0 ? arm1 + (WAVE_ARM - arm1) * wave : arm1);
    turnZ(arms[1]!, wave > 0 ? ((Math.sin(wavePhase) - 1) / 2) * WAVE_SWAY * wave : 0);
    // seated, the whole figure drops so its hips sit on the seat point; the torso is lifted clear of the legs' plane
    if (seat) {
      rig.position.y = (seat === 'car' ? SEATED_HIP_M : 0) / scale - HIP_Y;
      upper.position.y = t.upperLift;
      turnX(rig, 0);
    } else {
      rig.position.y = BOB * g * Math.abs(Math.sin(phase)) / scale;
      upper.position.y = 0;
      turnX(rig, LEAN * g);
    }
  };

  const puppet: Rigged = {
    kind, group, height,
    get phase() { return state.phase; },
    set phase(p: number) { state.phase = p; apply(state.phase, state.gait); },
    get gait() { return state.gait; },
    step(moved, dt, speed) { puppet.advance(moved, dt, speed); apply(state.phase, state.gait); },
    advance(moved, dt, speed) {
      const sp = Math.max(0, speed);
      stride = puppetStride(Math.max(sp, 0.6), LEG_LEN, s.swingGain);
      // the stride this step's distance is measured in is the person's own: phase += moved / stride x pi
      if (moved > 0 && Number.isFinite(moved)) state.phase += (moved / stride) * Math.PI;
      advanceGait(state, 0, sp, dt, LEG_LEN);
    },
    pose() { apply(state.phase, state.gait); },
    setSeat(next) { seat = next; apply(state.phase, state.gait); },
    setAir(amount) { air = Math.min(1, Math.max(0, amount)); apply(state.phase, state.gait); },
    setWave(amount, phase = 0) { wave = Math.min(1, Math.max(0, amount)); wavePhase = phase; apply(state.phase, state.gait); },
    poseAt(phase, gait) { state.phase = phase; state.gait = gait; apply(phase, gait); },
    clips() {
      if (!byCard) { group.updateMatrixWorld(true); return cardClips(group); }
      cards ??= byCard();
      cards.take({ phase: state.phase, gait: state.gait, seat, air, wave, wavePhase, stride });
      return cards.clips();
    },
    cardNames() {
      const names: string[] = [];
      (byCard ? (cards ??= byCard()).group : group).traverse((o) => { if ((o as THREE.Mesh).isMesh) names.push(o.name); });
      return names;
    },
    take(p) { seat = p.seat; air = p.air; wave = p.wave; wavePhase = p.wavePhase; stride = p.stride; state.phase = p.phase; state.gait = p.gait; apply(p.phase, p.gait); },
  };
  apply(0, 0);
  return puppet;
}

/** The pairs of cards cutting into each other over the poses a puppet can take: standing, two stride cycles, the air, and seated. */
export function puppetClips(p: Puppet): { a: string; b: string; kind: string; depth: number; at: string }[] {
  const seen = new Set<string>();
  const out: { a: string; b: string; kind: string; depth: number; at: string }[] = [];
  const save = { phase: p.phase, gait: p.gait };
  const check = (at: string) => {
    for (const c of p.clips()) {
      const key = `${c.a}|${c.b}|${c.kind}`;
      if (!seen.has(key)) { seen.add(key); out.push({ ...c, at }); }
    }
  };
  p.setAir(0); p.setSeat(null);
  p.poseAt(0, 0); check('idle');
  for (let i = 0; i < 24; i++) { p.poseAt((i / 12) * Math.PI, 1); check(`stride ${i}/12 pi`); }
  for (let i = 0; i < 8; i++) { p.poseAt((i / 4) * Math.PI, 0.5); check(`half gait ${i}/4 pi`); }
  p.poseAt(0, 0);
  for (const a of [0.5, 1]) { p.setAir(a); check(`jump ${a}`); }
  p.setAir(0);
  // hailing: one arm up, at both ends of its sway, standing
  for (const ph of [-Math.PI / 2, 0, Math.PI / 2]) { p.setWave(1, ph); check(`wave ${ph.toFixed(2)}`); }
  p.setWave(0);
  for (const seat of ['car', 'bike'] as const) { p.setSeat(seat); check(`seated ${seat}`); }
  p.setSeat(null);
  p.poseAt(save.phase, save.gait);
  return out;
}
