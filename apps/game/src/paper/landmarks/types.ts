/** Shared types of the landmark kits. */
import type * as THREE from 'three';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import type { Pt } from './geometry.ts';

export type G = CanvasRenderingContext2D;
/** The kit's print API as the landmark prints use it (see paper/lib/paperkit-2d.js printCard). */
export interface Print {
  g: G; r: () => number; px: number; U: number; box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number };
  fill(color: string): void;
  gradient(c0: string, c1: string, angle?: number): void;
  layer(shape: Pt[] | ((g: G, P: Print) => void), color?: string, opts?: Record<string, unknown>): void;
  draw(fn: (g: G, P: Print) => void): void;
  felt(amount?: number): void;
  innerShade(color: string, opts?: Record<string, unknown>): void;
}
export type Paint = (P: Print) => void;

/** What every kit builder needs: the paper, a seed and the two accents. */
export interface KitContext {
  paper: PaperTextures;
  seed: number;
  /** The two accents every piece carries against its base (marigold and prayer-flag blue in the valley's palette). */
  accents: [string, string];
  /** Card thickness, m (2.5-5 cm of a 1.7 m hero; the big flats read better a little thicker). */
  thickness: number;
}

export interface Solid { ring: Pt[]; height: number }

/** A built landmark piece: the group stands on y = 0 at its own origin, front toward +z. */
export interface Landmark {
  group: THREE.Group;
  /** Total height, m, of the built piece. */
  height: number;
  /** Named parts for tests and tools: kind -> count (e.g. roofFlats). */
  stats: Record<string, number>;
  /** Walk surface of the piece, if it carries one (a stair, a podium, a stupa plinth): height of the top at a point in the piece's frame, else null. */
  heightAt?: (x: number, z: number) => number | null;
  /** Solid volumes the walk must stop at: a convex ring in the piece's frame and the height it stands to over the piece's base. */
  solids?: Solid[];
}
