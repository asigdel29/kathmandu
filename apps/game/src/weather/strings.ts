/**
 * Tihar light strings on the old cores: cords of tissue strung between the street poles, each hung with small paper
 * bulbs (a marigold or orange diamond card with a paler lit core). The geometry here is plain arrays (tested); the
 * tile objects, the rise on the cord's base line and the night glow are in `tiharStrings.ts`.
 */
import { PALETTE, PRACTICALS } from '../paper/palette.ts';

export interface Pole { x: number; y: number; z: number }
export interface StringSpec { a: Pole; b: Pole; length: number }

/** Where the cord ties on a pole, metres above its base (the lamp-head height of the placeholder pole is 6.8). */
export const CORD_HEIGHT_M = 5.4;
export const STRING_MIN_M = 7;
export const STRING_MAX_M = 28;
/** The cord sags by this share of its span (plus a hand's width): a card string, not a cable. */
export const SAG_SHARE = 0.045;
export const BULB_EVERY_M = 1.5;
export const BULB_W_M = 0.3;
export const BULB_H_M = 0.4;
export const CORD_H_M = 0.07;
export const MAX_STRINGS_PER_TILE = 180;

/** Each pole is joined to its nearest neighbours within [min, max] metres, once per pair, nearest pairs first, capped. */
export function stringPairs(poles: readonly Pole[], opts: { min?: number; max?: number; perPole?: number; cap?: number } = {}): StringSpec[] {
  const { min = STRING_MIN_M, max = STRING_MAX_M, perPole = 2, cap = MAX_STRINGS_PER_TILE } = opts;
  const seen = new Set<string>(), out: StringSpec[] = [];
  for (let i = 0; i < poles.length; i++) {
    const near: { j: number; d: number }[] = [];
    for (let j = 0; j < poles.length; j++) {
      if (j === i) continue;
      const d = Math.hypot(poles[j]!.x - poles[i]!.x, poles[j]!.z - poles[i]!.z);
      if (d >= min && d <= max) near.push({ j, d });
    }
    near.sort((p, q) => p.d - q.d || p.j - q.j);
    for (const { j, d } of near.slice(0, perPole)) {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ a: poles[i]!, b: poles[j]!, length: d });
    }
  }
  out.sort((p, q) => p.length - q.length);
  return out.slice(0, cap);
}

export interface StringArrays {
  position: number[]; color: number[]; lamp: number[]; origin: number[]; axis: number[]; index: number[];
}

const hexRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
const lighten = (c: [number, number, number], k: number): [number, number, number] => [c[0] + (1 - c[0]) * k, c[1] + (1 - c[1]) * k, c[2] + (1 - c[2]) * k];
/** Outer bulb colours in turn: marigold, the Tihar orange, plaster cream, brick (accents against the cord). */
export const BULB_COLORS = [PALETTE.marigold, PRACTICALS.tiharString, PALETTE.plaster, PALETTE.brick] as const;

/**
 * One tile's strings as flat arrays. The cord is a band 7 cm tall following a shallow catenary; every 1.5 m a bulb
 * (a diamond card, then a smaller paler one in front: the lit core) hangs from it in the vertical plane of the cord.
 * `origin` and `axis` give each vertex the base line of its string on the ground (pole foot to pole foot): the rise
 * turns the whole string about that line.
 */
export function buildStringArrays(strings: readonly StringSpec[], seed = 1): StringArrays {
  const g: StringArrays = { position: [], color: [], lamp: [], origin: [], axis: [], index: [] };
  const cord = hexRgb(PALETTE.timber);
  const push = (p: [number, number, number], c: [number, number, number], lamp: number, o: Pole, ax: [number, number, number]) => {
    g.position.push(p[0], p[1], p[2]); g.color.push(c[0], c[1], c[2]); g.lamp.push(lamp);
    g.origin.push(o.x, o.y, o.z); g.axis.push(ax[0], ax[1], ax[2]);
    return g.position.length / 3 - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => g.index.push(a, b, c, a, c, d);
  strings.forEach((s, si) => {
    const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L;
    const axis: [number, number, number] = [ux, 0, uz];
    const base: Pole = { x: s.a.x, y: Math.min(s.a.y, s.b.y), z: s.a.z };
    const sag = L * SAG_SHARE + 0.15;
    const at = (t: number): [number, number, number] => [s.a.x + dx * t, s.a.y + (s.b.y - s.a.y) * t + CORD_HEIGHT_M - 4 * sag * t * (1 - t), s.a.z + dz * t];
    const segs = Math.max(6, Math.round(L / 1.2));
    let prev: [number, number] | undefined;
    for (let i = 0; i <= segs; i++) {
      const p = at(i / segs);
      const top = push([p[0], p[1] + CORD_H_M / 2, p[2]], cord, 0, base, axis), bot = push([p[0], p[1] - CORD_H_M / 2, p[2]], cord, 0, base, axis);
      if (prev) quad(prev[0], top, bot, prev[1]);
      prev = [top, bot];
    }
    const nb = Math.max(2, Math.round(L / BULB_EVERY_M));
    for (let k = 0; k < nb; k++) {
      const t = (k + 0.5) / nb, p = at(t);
      const col = hexRgb(BULB_COLORS[(k + si + seed) % BULB_COLORS.length]!);
      const core = lighten(hexRgb(PRACTICALS.tiharString), 0.55);
      const hx = (ux * BULB_W_M) / 2, hz = (uz * BULB_W_M) / 2;
      const top = p[1] - CORD_H_M / 2;
      // outer diamond
      const a0 = push([p[0], top, p[2]], col, 0.25, base, axis);
      const a1 = push([p[0] + hx, top - BULB_H_M * 0.42, p[2] + hz], col, 0.25, base, axis);
      const a2 = push([p[0], top - BULB_H_M, p[2]], col, 0.25, base, axis);
      const a3 = push([p[0] - hx, top - BULB_H_M * 0.42, p[2] - hz], col, 0.25, base, axis);
      quad(a0, a1, a2, a3);
      // the lit core, a little in front (+x/z normal side) so the two layers never share a plane
      const nx = -uz * 0.012, nz = ux * 0.012, w = 0.5, cy = top - BULB_H_M * 0.46;
      const c0 = push([p[0] + nx, cy + BULB_H_M * 0.3, p[2] + nz], core, 1, base, axis);
      const c1 = push([p[0] + nx + hx * w, cy, p[2] + nz + hz * w], core, 1, base, axis);
      const c2 = push([p[0] + nx, cy - BULB_H_M * 0.3, p[2] + nz], core, 1, base, axis);
      const c3 = push([p[0] + nx - hx * w, cy, p[2] + nz - hz * w], core, 1, base, axis);
      quad(c0, c1, c2, c3);
    }
  });
  return g;
}
