// Type declarations for the vendored paperkit-2d.js (the kit itself is plain ESM JavaScript, kept unchanged).
export type Pt = [number, number];
export function rng(seed?: number): () => number;
export function mix(a: string, b: string, t: number): string;
export function shade(c: string, k: number): string;
export function accentsFor(base: string): [string, string];
export const shape: {
  rect(w: number, h: number, ...rest: unknown[]): Pt[];
  [name: string]: (...args: any[]) => Pt[];
};
export function validateOutline(pts: Pt[]): { ok: boolean; [k: string]: unknown };
export function paperSheet(opts?: { size?: number; color?: string; seed?: number; fibres?: number; mottle?: number; grain?: number; tooth?: number }): HTMLCanvasElement | OffscreenCanvas;
export function printCard(pts: Pt[], opts?: {
  pxPerUnit?: number; scale?: number; sheet?: HTMLCanvasElement | OffscreenCanvas | null; seed?: number; paint?: ((P: any) => void) | null; maxPx?: number;
  bleed?: string | null; tooth?: number; effects?: number; holes?: Pt[][] | null;
}): { canvas: HTMLCanvasElement | OffscreenCanvas; box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number }; pxPerUnit: number; mean: string; glow: HTMLCanvasElement | OffscreenCanvas | null };
