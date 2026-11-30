/**
 * Shared tools of the street pieces: the card constants (metres, the hero is 1.7 m), the print API's shape, outline
 * helpers and the few motifs more than one piece uses. Every piece's outline and print is designed in its own file for
 * this valley (docs/paper-spec.md); nothing here draws a subject.
 */
import * as THREE from 'three';
import { makeCard, type PaperTextures } from '../lib/paperkit-3d.js';
import { rng, type Pt } from '../lib/paperkit-2d.js';
import { PALETTE } from '../palette.ts';

export type { Pt };
export type G = CanvasRenderingContext2D;

/** The print API of one card (paperkit-2d printCard), in shape units: metres, y up. */
export interface Print {
  g: G; r: () => number; box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number }; px: number; U: number; pts: Pt[];
  fill(c: string): void;
  gradient(c0: string, c1: string, angle?: number): void;
  layer(shape: Pt[] | ((g: G, P: Print) => void), color?: string | CanvasGradient, opts?: Record<string, unknown>): void;
  parts(fn: (g: G, ink: (c: string, how?: 'print') => string) => void, opts?: Record<string, unknown>): void;
  draw(fn: (g: G, P: Print) => void): void;
  glow(fn: (g: G, P: Print) => void): void;
  felt(a?: number): void;
  innerShade(c: string, o?: Record<string, unknown>): void;
  marks(kind: string, o?: Record<string, unknown>): void;
}
export type Paint = (P: Print) => void;

/** What a kind's builder gets: the paper stock, a seed for this variant and the variant's index. */
export interface BuildCtx { paper: PaperTextures; seed: number; variant: number }

/** The kit's unit: its values are authored for a 3.6-unit hero, the game's is 1.7 m. */
export const U = 1.7 / 3.6;
/** Card thickness: 2.2 % of the hero. */
export const THICK = 0.08 * U;
/** The pale cut-edge highlight at its widest. */
export const EDGE = 0.08 * U;
/** Contact darkening on a card's foot: the world's umber, soft, as high as a hand. */
export const CONTACT = { amount: 0.14, height: 0.4 * U * 2, color: '#6b4524' };
/** Layer effect size in shape metres: the kit's 1 = 0.1 unit, here a short soft shadow about 2 px on screen. */
export const DEPTH = 0.4;

/** A printed card for a piece: thickness, cut edge and contact darkening are the project's. */
export function card(pts: Pt[], paint: Paint, ctx: BuildCtx, o: Record<string, unknown> = {}): THREE.Mesh {
  return makeCard(pts, {
    paint, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, contact: CONTACT, pxPerUnit: 110, seed: ctx.seed, back: 'mirror', rimLight: [-0.55, 0.83],
    ...o,
  });
}

/** A card that hangs or is mounted, not standing on the page: no contact darkening, a cut edge all round. */
export const mounted = { contact: null, folds: [] as string[] };

export const rngOf = (seed: number): (() => number) => rng(seed);
export const range = (r: () => number, a: number, b: number): number => a + (b - a) * r();
export const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;

/** A rounded rectangle outline from (x0, y0) to (x1, y1), corner radius k. */
export function rrect(x0: number, y0: number, x1: number, y1: number, k = 0.05, seg = 5): Pt[] {
  k = Math.min(k, (x1 - x0) / 2, (y1 - y0) / 2);
  const pts: Pt[] = [];
  const arc = (cx: number, cy: number, a0: number) => { for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; pts.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]); } };
  arc(x1 - k, y0 + k, -Math.PI / 2); arc(x1 - k, y1 - k, 0); arc(x0 + k, y1 - k, Math.PI / 2); arc(x0 + k, y0 + k, Math.PI);
  return pts;
}

/** A polygon approximating an ellipse. */
export function ellipse(cx: number, cy: number, rx: number, ry: number, n = 28): Pt[] {
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as Pt; });
}

/** Snap the foot of an outline onto y = 0 (a hinge needs a flat straight base). */
export const footed = (pts: Pt[], eps = 0.02): Pt[] => pts.map(([x, y]) => [x, y < eps ? 0 : y] as Pt);

/** The two lead inks and the accents every piece draws from (palette.ts), with the value steps they need. */
export const INK = {
  ...PALETTE,
  leafLight: '#8FA567', leafMid: '#6B8856', leafDark: '#46613A',
  marigoldLight: '#F2B34A', marigoldDeep: '#D9761E',
  lilac: '#9C88C6', lilacLight: '#BCABDF', lilacDeep: '#7863A8',
  flagRed: '#C0432E', flagGreen: '#5C8A4A', flagYellow: '#E6B83C', flagWhite: '#F1E8D2',
  steel: '#7A7F82', steelDark: '#555A5E',
  bark: '#6B5240', barkDark: '#4A3626',
} as const;

/** Slightly different value of a hex colour by k (-1..1), used for tonal steps of a layer. */
export function tone(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l + k * 0.5, 0.03, 0.97));
  return `#${c.getHexString()}`;
}

/** A fat almond or heart-shaped leaf fills (paperkit fillLeaf is the almond); this is the peepal's heart with a drip tip. */
export function fillHeart(g: G, x: number, y: number, L: number, a: number): void {
  const c = Math.cos(a), s = Math.sin(a);
  const P = (u: number, v: number): [number, number] => [x + c * u * L - s * v * L, y + s * u * L + c * v * L];
  const pts: [number, number][] = [P(0, 0)];
  // from the stem: round shoulders (two lobes), then a long drip tip
  const lobes: [number, number][] = [[0.05, 0.12], [0.14, 0.3], [0.3, 0.38], [0.46, 0.32], [0.62, 0.2], [0.8, 0.09], [1, 0]];
  for (const [u, v] of lobes) pts.push(P(u, v));
  for (let i = lobes.length - 2; i >= 0; i--) pts.push(P(lobes[i]![0], -lobes[i]![1]));
  g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fill();
}

/** A round bloom: n petals round a centre. */
export function fillBloom(g: G, x: number, y: number, R: number, n = 5, ph = 0): void {
  for (let i = 0; i < n; i++) { const a = ph + (i / n) * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55, R * 0.48, 0, Math.PI * 2); g.fill(); }
  g.beginPath(); g.arc(x, y, R * 0.5, 0, Math.PI * 2); g.fill();
}

/** Diagonal stripes clipped to a rectangle (awnings, collars): bands of `w` alternating colours. */
export function stripes(g: G, x0: number, y0: number, x1: number, y1: number, w: number, colors: readonly string[], lean = 0): void {
  g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
  let i = 0;
  for (let x = x0 - (y1 - y0) * Math.abs(lean); x < x1 + (y1 - y0) * Math.abs(lean); x += w, i++) {
    g.fillStyle = colors[i % colors.length]!;
    g.beginPath(); g.moveTo(x, y0); g.lineTo(x + w, y0); g.lineTo(x + w + lean * (y1 - y0), y1); g.lineTo(x + lean * (y1 - y0), y1); g.closePath(); g.fill();
  }
  g.restore();
}

/** Seeded variation of a kind's size: +-15 %. */
export const sizeJitter = (r: () => number): number => 0.85 + 0.3 * r();
