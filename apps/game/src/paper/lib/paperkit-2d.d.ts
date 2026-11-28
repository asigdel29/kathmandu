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
