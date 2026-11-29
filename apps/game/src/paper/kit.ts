/**
 * Typed access to the vendored kit's 2D print helpers (the kit itself stays unchanged and untyped): the pieces the
 * figures and vehicles are drawn with. `drawnPiece` cuts and prints one drawing: every fill is its own layer.
 */
import * as k2 from './lib/paperkit-2d.js';

export type Pt = [number, number];
export type Ctx = CanvasRenderingContext2D;
/** `ink('#hex')` is black for the cut and the real colour for the print; `ink(c, 'print')` is a flat detail that never changes the cut. */
export type Ink = (color: string, how?: 'print') => string;
export type Draw = (g: Ctx, ink: Ink) => void;
/** The print API handed to a `paint(P)` function (the kit's printCard). */
export interface Print {
  fill(c: string): void;
  gradient(c0: string, c1: string, angle?: number): void;
  layer(shape: Pt[] | ((g: Ctx, P: Print) => void), color?: string, opts?: Record<string, unknown>): void;
  parts(fn: (g: Ctx, ink: Ink) => void, opts?: Record<string, unknown>): void;
  marks(kind: string, opts?: Record<string, unknown>): void;
  draw(fn: (g: Ctx, P: Print) => void): void;
  glow(fn: (g: Ctx) => void): void;
  felt(amount?: number): void;
  innerShade(color: string, opts?: Record<string, unknown>): void;
  box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number };
  U: number; px: number; r: () => number; g: Ctx;
}
export type Paint = (P: Print) => void;

interface Kit2D {
  drawnPiece(draw: Draw, opts?: { w?: number; h?: number; res?: number; simplify?: number; finish?: boolean; layered?: boolean; layer?: Record<string, unknown>; name?: string }): [Pt[], Paint];
  draw2: {
    ell(g: Ctx, x: number, y: number, rx: number, ry: number, rot?: number): void;
    rect(g: Ctx, x: number, y: number, w: number, h: number, rr?: number): void;
    poly(g: Ctx, pts: Pt[]): void;
  };
  shade(color: string, k: number): string;
  mix(a: string, b: string, t: number): string;
  rng(seed?: number): () => number;
}
const kit = k2 as unknown as Kit2D;
export const drawnPiece = kit.drawnPiece;
export const D = kit.draw2;
export const shade = kit.shade;
export const mix = kit.mix;
export const rng = kit.rng;
