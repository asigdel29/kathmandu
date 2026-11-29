/**
 * The rise: buildings stand up on a crease at their base when their tile streams in, nearest first, and fold flat
 * again when it is unloaded, farthest first (the exact reverse). The motion is the kit's flap spring (8-15 %
 * overshoot, a quiver, still by ~1 s), baked once into a curve the vertex shader reads, so a whole tile of buildings
 * moves without a CPU pass per frame. Nothing scales or fades.
 *
 * Every wall quad hinges on its own base edge and falls inward, outer face up, so a folded building is a stack of
 * printed cards lying on its footprint (a paper tube flattened); the roof lid closes straight down onto them, last.
 * This file is the pure part: the curves, the order and the geometry of one pose (the shader in material.ts is its
 * twin, and the tests check both against these numbers).
 */
import * as THREE from 'three';
import { FlapSpring } from '../lib/paper-motion.js';

export const CURVE_HZ = 240;
export const CURVE_SECONDS = 1.6;
export const CURVE_N = Math.round(CURVE_HZ * CURVE_SECONDS);
/** The flap's size (0..1): small, quick pieces. */
export const RISE_SIZE = 0.3;
/** Seconds between neighbours in the flat-stack order (0.05-0.1 s), and the longest the whole stagger may take. */
export const STAGGER_S = 0.07;
export const MAX_STAGGER_S = 1.2;
/** The roof lid follows its walls a little late: roofs close last. */
export const LID_LAG_S = 0.12;
/** Seconds after the last building's start until the last has settled (rise) or landed (fold): a safe margin. */
export const RISE_TAIL_S = 1.1;
/** Folded flat, walls and lids lie on the page, not in it: the base sits 0.3 m under the page (so a wall never shows a gap), the fold lifts it by this much; lids a little more, so they lie on top of the walls. */
export const WALL_LIFT_M = 0.34;
/** Each wall's own extra lift (a hash of its facing), so cards stacked on one footprint never share a plane. */
export const WALL_LIFT_SPREAD_M = 0.14;
export const LID_LIFT_M = 0.62;

export interface RiseCurves { rise: Float32Array; fold: Float32Array }

/** The flap spring's rise (0 -> 1, overshooting) and fall (1 -> 0), p sampled at CURVE_HZ for CURVE_SECONDS. */
export function bakeRiseCurves(size = RISE_SIZE): RiseCurves {
  const rise = new Float32Array(CURVE_N), fold = new Float32Array(CURVE_N);
  const up = new FlapSpring({ size }); up.set(1);
  const down = new FlapSpring({ size }); down.reset(1); down.set(0);
  for (let i = 0; i < CURVE_N; i++) {
    up.step(1 / CURVE_HZ); down.step(1 / CURVE_HZ);
    rise[i] = up.p; fold[i] = down.p;
  }
  return { rise, fold };
}

/** p at time t (seconds since the start of the gesture) by linear interpolation; before 0 the start, after the end the last value. */
export function flapAt(curve: Float32Array, t: number, start: number): number {
  if (t <= 0) return start;
  const f = t * CURVE_HZ, i = Math.floor(f);
  if (i >= CURVE_N - 1) return curve[CURVE_N - 1]!;
  const a = curve[i]!, b = curve[i + 1]!;
  return a + (b - a) * (f - i);
}

/** Seconds until the gesture ends (the curve's end). */
export const CURVE_END_S = CURVE_SECONDS;

export interface Centre { cx: number; cz: number }

/**
 * Start delays of a tile's buildings in the flat-stack order: the building nearest the hero first, each next 0.07 s
 * after the last; a tile with so many that the whole stagger would pass MAX_STAGGER_S rises in groups of equal
 * distance rank instead. Ties break by index, so the order is deterministic.
 */
export function riseDelays(centres: readonly Centre[], focusX: number, focusZ: number): Float32Array {
  const n = centres.length, out = new Float32Array(n);
  if (n === 0) return out;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const da = (centres[a]!.cx - focusX) ** 2 + (centres[a]!.cz - focusZ) ** 2, db = (centres[b]!.cx - focusX) ** 2 + (centres[b]!.cz - focusZ) ** 2;
    return da - db || a - b;
  });
  const group = Math.max(1, Math.ceil((n * STAGGER_S) / MAX_STAGGER_S));
  order.forEach((idx, rank) => { out[idx] = Math.floor(rank / group) * STAGGER_S; });
  return out;
}

/** The fold's delays are the rise's reversed: the building that rose last falls first. */
export function foldDelays(rise: Float32Array): Float32Array {
  let max = 0;
  for (const d of rise) if (d > max) max = d;
  return rise.map((d) => max - d);
}

export function maxOf(a: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < a.length; i++) if (a[i]! > m) m = a[i]!;
  return m;
}

/** A wall point's pose as the flap p goes 0 (lying flat on the footprint, inward) .. 1 (upright) .. past 1: the shader's twin. */
export function wallPose(base: [number, number, number], height: number, nx: number, nz: number, p: number, lift = WALL_LIFT_M): [number, number, number] {
  const phi = (1 - p) * Math.PI / 2, l = Math.hypot(nx, nz) || 1;
  return [base[0] - (nx / l) * height * Math.sin(phi), base[1] + height * Math.cos(phi) + (1 - p) * lift, base[2] - (nz / l) * height * Math.sin(phi)];
}

/** The roof lid's height change from its upright place: it closes straight down onto the folded walls. */
export function lidDrop(eaveHeight: number, p: number): number {
  const phi = (1 - p) * Math.PI / 2;
  return eaveHeight * (Math.cos(phi) - 1) + (1 - p) * LID_LIFT_M;
}

/**
 * The game's one rise clock, in seconds of the fixed game timeline (the capture hook restarts it): both the wall and
 * the shadow shaders read `time`, the curve texture holds the baked flap.
 */
export class RiseClock {
  readonly time = { value: 0 };
  readonly curve: { value: THREE.DataTexture };
  constructor(curves: RiseCurves = bakeRiseCurves()) {
    const data = new Float32Array(CURVE_N * 2);
    data.set(curves.rise, 0); data.set(curves.fold, CURVE_N);
    const tex = new THREE.DataTexture(data, CURVE_N, 2, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.curve = { value: tex };
  }
  advance(dt: number): void { this.time.value += dt; }
  reset(): void { this.time.value = 0; }
}
