// Type declarations for the vendored paperkit-2d.js (the kit itself is plain ESM JavaScript, kept unchanged).
export type Pt = [number, number];
export function rng(seed?: number): () => number;
export function mix(a: string, b: string, t: number): string;
export function shade(c: string, k: number): string;
export function accentsFor(base: string): [string, string];
export const shape: {
  rect(w: number, h: number, ...rest: unknown[]): Pt[];
  radial(r: () => number, o?: Record<string, unknown>): Pt[];
  mound(r: () => number, o?: Record<string, unknown>): Pt[];
  hill(r: () => number, o?: Record<string, unknown>): Pt[];
  waves(r: () => number, o?: Record<string, unknown>): Pt[];
  ngon(n?: number, r?: number, o?: Record<string, unknown>): Pt[];
  roundedRect(w: number, h: number, r?: number, segs?: number): Pt[];
  [name: string]: (...args: any[]) => Pt[];
};
export function validateOutline(pts: Pt[]): { ok: boolean; [k: string]: unknown };
export function toRGB(hex: string): [number, number, number];
export function roughen(pts: Pt[], r: () => number, opts?: { amp?: number | null; step?: number | null; period?: number; tear?: number; keepBase?: boolean }): Pt[];
export function fillLeaf(g: CanvasRenderingContext2D, x: number, y: number, L: number, a: number, wf?: number): void;
export function fillLimb(g: CanvasRenderingContext2D, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w0: number, w1: number, n?: number): void;
export function limbPoint(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, t: number): Pt;
export function spanAt(pts: Pt[], y: number): [number, number] | null;
export function fromDrawing(draw: (g: CanvasRenderingContext2D) => void, opts?: { w?: number; h?: number; res?: number; simplify?: number; name?: string }): Pt[];
export const draw2: {
  ell(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot?: number): void;
  rect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rr?: number): void;
  poly(g: CanvasRenderingContext2D, pts: Pt[]): void;
};
export function drawnPiece(draw: (g: CanvasRenderingContext2D, ink: (c: string, how?: 'print') => string) => void, opts?: Record<string, unknown>): [Pt[], (P: any) => void];
export function paperSheet(opts?: { size?: number; color?: string; seed?: number; fibres?: number; mottle?: number; grain?: number; tooth?: number }): HTMLCanvasElement | OffscreenCanvas;
export interface PrintOptions {
  pxPerUnit?: number; scale?: number; sheet?: HTMLCanvasElement | OffscreenCanvas | null; seed?: number; paint?: ((P: any) => void) | null; maxPx?: number;
  bleed?: string | null; tooth?: number; effects?: number; holes?: Pt[][] | null;
  /** Game addition: the back of the card printed just before, in that print's colour (`Share`). */
  back?: boolean;
}
export interface PrintResult { canvas: HTMLCanvasElement | OffscreenCanvas; box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number }; pxPerUnit: number; mean: string; glow: HTMLCanvasElement | OffscreenCanvas | null }
export function printCard(pts: Pt[], opts?: PrintOptions): PrintResult;
/** Called after every print with its time (ms) and size (px); null removes it. */
export function onPrint(fn: ((ms: number, w: number, h: number) => void) | null): void;
/** Game addition, for the tests: off, a layer's passes run over the whole card, as the kit did before it bounded them. */
export function setLayerBounds(on: boolean): void;
/** The bounding box of an outline, in its own units. */
export function bbox(pts: Pt[]): PrintResult['box'];
export type DrawingOptions = { w?: number; h?: number; res?: number; simplify?: number; name?: string };
/** Game addition: answer a `fromDrawing` trace from a record instead of tracing (`trace` is the kit's own). null removes the hook. */
export function setDrawingHook(fn: ((draw: (g: CanvasRenderingContext2D) => void, opts: DrawingOptions, trace: (draw: (g: CanvasRenderingContext2D) => void, opts: DrawingOptions) => Pt[]) => Pt[]) | null): void;
/** Game addition: answer prints from a record instead of drawing (`draw` is the kit's own printing). null removes the hook. */
export function setPrintHook(fn: ((pts: Pt[], opts: PrintOptions, draw: (pts: Pt[], opts: PrintOptions) => PrintResult) => PrintResult) | null): void;
/** Whether reading a canvas back stops the page here (WebKit): the build then keeps every card on the GPU. */
export function readbackIsSlow(userAgent?: string): boolean;
/** The density of each print of the builds that follow (one for all, or one for each print in order); null: as asked. */
export function setPrintDetail(detail: number | readonly number[] | null): void;
