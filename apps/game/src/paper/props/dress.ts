/**
 * The companions that stand with the street's props (dressing.ts places them): a pot of marigolds, a tuft of weeds,
 * a stack of crates, a dustbin. Low pieces, each two layered printed planes slotted at 90 deg.
 */
import * as THREE from 'three';
import { crossCard } from '../lib/paperkit-3d.js';
import { draw2, fillLeaf } from '../lib/paperkit-2d.js';
import type { Builder } from './kinds.ts';
import { CONTACT, DEPTH, EDGE, INK, rngOf, THICK, type BuildCtx, type G, type Paint, type Pt } from './ink.ts';
import { drawnPiece } from './street.ts';

type Ink = (c: string, how?: 'print') => string;
const root = (...children: THREE.Object3D[]): THREE.Group => { const g = new THREE.Group(); g.add(...children); return g; };

/** Two printed planes slotted at 90 deg (turned a little off the street's axis), so the piece is never a sliver from any side. */
function cross(ctx: BuildCtx, draw: (g: G, ink: Ink) => void, w: number, h: number, res: number): THREE.Group {
  const [ptsA, paintA] = drawnPiece(draw, w, h, ctx.seed, res), [ptsB, paintB] = drawnPiece(draw, w, h, ctx.seed + 5, res);
  const g = root(crossCard(ptsA, { paint: paintA, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE * 0.8, seed: ctx.seed, pxPerUnit: 110, contact: CONTACT, back: 'mirror', second: { pts: ptsB, paint: paintB } }));
  g.rotation.y = 0.4;
  return g;
}

const BLOOMS = [[INK.marigold, INK.marigoldLight], [INK.flagWhite, INK.marigoldLight], [INK.flagRed, INK.marigold], [INK.marigoldLight, INK.flagYellow]] as const;

const planter: Builder = {
  build(ctx: BuildCtx) {
    const [a, b] = BLOOMS[ctx.variant % 4]!;
    const draw = (g: G, ink: Ink) => {
      const R = rngOf(ctx.seed);
      g.fillStyle = ink('#B8643E'); draw2.poly(g, [[-0.3, 0], [0.3, 0], [0.38, 0.5], [-0.38, 0.5]]);                         // the clay pot
      g.fillStyle = ink(INK.plaster); draw2.rect(g, -0.42, 0.46, 0.84, 0.12, 0.04);                                         // its cream rim
      g.fillStyle = ink('#D9A06E', 'print'); draw2.rect(g, -0.2, 0.14, 0.4, 0.05, 0.02);
      g.fillStyle = ink(INK.leafMid); draw2.ell(g, 0, 0.7, 0.4, 0.2);                                                         // leaves
      for (let i = 0; i < 6; i++) { g.fillStyle = ink(i % 2 ? a : b); draw2.ell(g, (i - 2.5) * 0.13 + (R() - 0.5) * 0.05, 0.78 + (i % 3) * 0.07, 0.115, 0.115); }
    };
    return cross(ctx, draw, 1.2, 1.1, 110);
  },
};

/** The tuft's silhouette: a chunky mound of five fat lobes (no thin tips: they would print as slivers), foot on y = 0. */
function tuftOutline(r: () => number): Pt[] {
  const lobes = 5, pts: Pt[] = [[-0.62, 0]];
  for (let i = 0; i < lobes; i++) {
    const x = -0.52 + (i / (lobes - 1)) * 1.04, top = 0.5 + 0.3 * Math.sin((i / (lobes - 1)) * Math.PI) + (r() - 0.5) * 0.14, w = 0.17;
    pts.push([x - w, top * 0.6], [x - w * 0.5, top * 0.93], [x, top], [x + w * 0.5, top * 0.93], [x + w, top * 0.6]);
  }
  pts.push([0.62, 0]);
  return pts;
}

/** A low tuft of broad leaves: two printed planes slotted at 90 deg, so it is never a sliver from any side. */
const tuft: Builder = {
  // low weeds do not throw a shadow: a plane that lies along the light would print as a stick on the page
  castShadow: false,
  build(ctx: BuildCtx) {
    const flower = [INK.marigold, INK.flagWhite, null, INK.flagBlue, null][ctx.variant % 5] ?? null;
    const plane = (seed: number): [Pt[], Paint] => {
      const pts = tuftOutline(rngOf(seed));
      const paint: Paint = (P) => {
        const R = rngOf(seed + 3);
        P.fill(INK.leafMid); P.felt(0.7);
        for (const [col, n] of [[INK.leafDark, 4], [INK.leafLight, 4]] as [string, number][]) {
          P.layer((g) => { for (let i = 0; i < n; i++) fillLeaf(g, -0.4 + (i / (n - 1)) * 0.8 + (R() - 0.5) * 0.1, 0.02, 0.34 + R() * 0.16, Math.PI / 2 + (i - (n - 1) / 2) * 0.3, 0.46); }, col, { depth: DEPTH * 0.7 });
        }
        if (flower) P.layer((g) => { g.beginPath(); g.arc((R() - 0.5) * 0.4, 0.55, 0.09, 0, Math.PI * 2); g.fill(); }, flower, { depth: DEPTH * 0.6 });
      };
      return [pts, paint];
    };
    const [ptsA, paintA] = plane(ctx.seed), [ptsB, paintB] = plane(ctx.seed + 11);
    const g = root(crossCard(ptsA, { paint: paintA, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE * 0.8, seed: ctx.seed, pxPerUnit: 120, contact: CONTACT, back: 'mirror', second: { pts: ptsB, paint: paintB } }));
    g.rotation.y = 0.4;
    return g;
  },
};

const crates: Builder = {
  build(ctx: BuildCtx) {
    const n = 2 + (ctx.variant % 2), wood = ['#B98753', '#A8744A', '#C99A62'];
    const draw = (g: G, ink: Ink) => {
      const R = rngOf(ctx.seed);
      for (let k = 0; k < n; k++) {
        const x = (k - (n - 1) / 2) * 0.6, y = (k % 2) * 0.46;
        g.fillStyle = ink(wood[(k + ctx.variant) % 3]!); draw2.rect(g, x - 0.32, y, 0.64, 0.46, 0.04);
        g.fillStyle = ink(INK.bark, 'print'); draw2.rect(g, x - 0.32, y + 0.19, 0.64, 0.05, 0.01);
        g.fillStyle = ink(INK.timber); draw2.rect(g, x - 0.32, y, 0.07, 0.46, 0.02); draw2.rect(g, x + 0.25, y, 0.07, 0.46, 0.02);
      }
      g.fillStyle = ink(ctx.variant === 1 ? INK.marigold : INK.flagBlue); draw2.ell(g, 0.15, 0.98, 0.24, 0.17);                    // a sack on top
      g.fillStyle = ink(INK.plaster); draw2.ell(g, 0.15, 1.1, 0.07, 0.05);
      void R;
    };
    return cross(ctx, draw, 1.8, 1.4, 110);
  },
};

const bin: Builder = {
  build(ctx: BuildCtx) {
    const body = ctx.variant ? INK.flagGreen : INK.flagBlue;
    const draw = (g: G, ink: Ink) => {
      g.fillStyle = ink(body); draw2.rect(g, -0.28, 0, 0.56, 0.78, 0.07);
      g.fillStyle = ink(INK.plaster); draw2.rect(g, -0.32, 0.72, 0.64, 0.1, 0.04);
      g.fillStyle = ink('#2E2520', 'print'); draw2.rect(g, -0.28, 0.3, 0.56, 0.05, 0.01);
      g.fillStyle = ink(INK.flagWhite); draw2.ell(g, -0.1, 0.9, 0.1, 0.08);                                                           // paper spilling out
      g.fillStyle = ink(INK.marigold); draw2.ell(g, 0.1, 0.88, 0.08, 0.06);
    };
    return cross(ctx, draw, 1.0, 1.1, 120);
  },
};

export const DRESS_BUILDERS: Record<string, Builder> = { planter, tuft, crates, bin };
