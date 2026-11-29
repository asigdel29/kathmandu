import { rng, type Pt } from '../paper/lib/paperkit-2d.js';

/** A hand-torn closed outline as points; the same seed always tears the same way. */
export interface TearOpts {
  /** Slow wander of the edge, as a fraction of the size (0.02 = a scissor cut gone slightly off line). */
  amp?: number;
  /** Fine fibre nibble, as a fraction of the size. */
  fibre?: number;
  /** Distance between points, px. */
  step?: number;
}

/** Torn circle of radius r about (cx, cy): the edge only ever moves inward from r, so r bounds the shape. */
export function tornRing(seed: number, cx: number, cy: number, r: number, { amp = 0.025, fibre = 0.012, step = 3 }: TearOpts = {}): Pt[] {
  const rand = rng(seed);
  const n = Math.max(24, Math.round((2 * Math.PI * r) / step));
  const harmonics = [3, 5, 8, 13].map((k) => ({ k, ph: rand() * Math.PI * 2, a: 1 / k }));
  const norm = harmonics.reduce((s, h) => s + h.a, 0);
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    let w = 0;
    for (const h of harmonics) w += h.a * Math.sin(h.k * t + h.ph);
    // 0 .. 1, where 1 is the full radius; the wander and the nibble only take paper away.
    const wander = (w / norm + 1) / 2;
    const nibble = rand() * rand();
    const k = 1 - amp * (1 - wander) * 2 - fibre * nibble * 2;
    pts.push([cx + Math.cos(t) * r * k, cy + Math.sin(t) * r * k]);
  }
  return pts;
}

/** Torn rectangle (x0, y0)-(x1, y1), clockwise from the top-left; edges only move inward. */
export function tornRect(seed: number, x0: number, y0: number, x1: number, y1: number, { amp = 0.004, fibre = 0.003, step = 4 }: TearOpts = {}): Pt[] {
  const rand = rng(seed);
  const size = Math.min(x1 - x0, y1 - y0);
  const side = (len: number) => {
    const n = Math.max(4, Math.round(len / step));
    const ph = [rand() * 6.28, rand() * 6.28];
    const out: number[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const wander = (Math.sin(u * 9 + ph[0]!) + Math.sin(u * 23 + ph[1]!) * 0.5 + 1.5) / 3;
      out.push(size * (amp * (1 - wander) * 2 + fibre * rand() * rand() * 2));
    }
    return out;
  };
  const top = side(x1 - x0), right = side(y1 - y0), bottom = side(x1 - x0), left = side(y1 - y0);
  const pts: Pt[] = [];
  top.forEach((d, i) => pts.push([x0 + ((x1 - x0) * i) / (top.length - 1), y0 + d]));
  right.forEach((d, i) => pts.push([x1 - d, y0 + ((y1 - y0) * i) / (right.length - 1)]));
  bottom.forEach((d, i) => pts.push([x1 - ((x1 - x0) * i) / (bottom.length - 1), y1 - d]));
  left.forEach((d, i) => pts.push([x0 + d, y1 - ((y1 - y0) * i) / (left.length - 1)]));
  return pts;
}

/** Hand-cut rounded corners for a card: four radii a little different from each other (px). */
export function cutCorners(seed: number, base = 4): [number, number, number, number] {
  const rand = rng(seed);
  return [0, 1, 2, 3].map(() => +(base * (0.7 + rand() * 0.7)).toFixed(1)) as [number, number, number, number];
}
