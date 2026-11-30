/**
 * Street furniture: the streetlight (a card pole with a lit lantern), the concrete pole with its printed insulators
 * (no wires: thin lines are banned), the transformer on its pole, the rooftop water tank (a small prism, ink-dark under a
 * cream lid), rebar combs on unfinished roofs, rooftop clutter and parapet pots.
 */
import * as THREE from 'three';
import { crossCard, fanCard, prismFold } from '../lib/paperkit-3d.js';
import { draw2, fillLimb, fromDrawing, shape } from '../lib/paperkit-2d.js';
import type { Builder } from './kinds.ts';
import { CONTACT, DEPTH, EDGE, ellipse, footed, INK, range, rngOf, rrect, THICK, tone, type BuildCtx, type Paint, type Pt, type Print } from './ink.ts';

const root = (...children: THREE.Object3D[]): THREE.Group => { const g = new THREE.Group(); g.add(...children); return g; };

// ---- the streetlight -----------------------------------------------------------------------------------------------

/** Where the lantern hangs, for the lamp pools (lighting.ts). */
export const LANTERN = { reach: 1.3, height: 6.66 } as const;
const POLE_INK = '#4B433C';
/** How far a pole's two planes may swing round 45 deg off the line of sight. */
const POLE_TURN = 0.25;

function streetlightArm(r: () => number): Pt[] {
  const lean = range(r, -0.03, 0.03);
  return footed(fromDrawing((g) => {
    g.fillStyle = '#000';
    draw2.rect(g, -0.5, 0, 1.0, 0.6, 0.06);
    fillLimb(g, 0, 0.4, lean, 3.4, 0, 6.4, 0.64, 0.4);
    fillLimb(g, 0, 6.05, 0.45, 6.78, 1.15, 6.64, 0.4, 0.32);
    draw2.rect(g, 0.72, 6.28, 1.16, 0.74, 0.14);
    draw2.ell(g, 1.3, 7.04, 0.7, 0.17);
  }, { w: 4.6, h: 7.4, res: 70, simplify: 1, name: 'streetlight' }));
}

function paintStreetlight(variant: number): Paint {
  const band = [INK.flagBlue, INK.marigold, INK.flagGreen][variant % 3]!, hood = [INK.brickDeep, INK.timber, INK.brick][variant % 3]!;
  return (P: Print) => {
    P.fill(POLE_INK);
    P.felt(0.8);
    P.layer([[-0.34, 1.35], [0.34, 1.35], [0.34, 1.95], [-0.34, 1.95]], band, { depth: DEPTH, lip: 0.7 });          // a painted band
    P.layer([[-0.38, 2.6], [0.38, 2.6], [0.38, 2.76], [-0.38, 2.76]], INK.plaster, { depth: DEPTH * 0.7 });             // a whitewash ring
    P.layer([[-0.54, 0], [0.54, 0], [0.54, 0.58], [-0.54, 0.58]], INK.plaster, { rim: 0.7, depth: DEPTH });           // the plinth
    P.layer(rrect(0.72, 6.28, 1.88, 7.02, 0.14), hood, { rim: 0.6, depth: DEPTH });                                // the lantern body
    P.layer(rrect(0.9, 6.42, 1.7, 6.88, 0.1), '#FFD27A', { lip: 0.4, depth: DEPTH * 0.7 });                        // its lit pane
    P.layer(ellipse(1.3, 7.04, 0.74, 0.19), INK.plaster, { rim: 0.8, depth: DEPTH });                              // the cream hood
    P.glow((g) => { g.beginPath(); g.roundRect(0.9, 6.42, 0.8, 0.46, 0.1); g.fill(); });
    P.innerShade('#1f1a16', { alpha: 0.3, blurPx: 8 });
  };
}

const streetlight: Builder = {
  glow: { color: '#FFD27A', gain: 2.5 },
  crossTurn: POLE_TURN,
  contact: { rx: 1.1, rz: 2.4, shift: 1.3 },
  build(ctx: BuildCtx) {
    const r = rngOf(ctx.seed);
    const stem = fromDrawing((g) => { g.fillStyle = '#000'; draw2.rect(g, -0.5, 0, 1.0, 0.6, 0.06); fillLimb(g, 0, 0.4, 0, 3.4, 0, 6.4, 0.64, 0.4); draw2.ell(g, 0, 6.5, 0.46, 0.26); }, { w: 1.2, h: 6.8, res: 70, name: 'pole' });
    const band = [INK.flagBlue, INK.marigold, INK.flagGreen][ctx.variant % 3]!;
    return root(crossCard(streetlightArm(r), {
      paint: paintStreetlight(ctx.variant), paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 90, contact: CONTACT, back: 'mirror',
      second: { pts: footed(stem), paint: (P: Print) => { P.fill(POLE_INK); P.felt(0.8); P.layer([[-0.54, 0], [0.54, 0], [0.54, 0.58], [-0.54, 0.58]], INK.plaster, { rim: 0.7, depth: DEPTH }); P.layer([[-0.34, 1.35], [0.34, 1.35], [0.34, 1.95], [-0.34, 1.95]], band, { depth: DEPTH }); P.layer([[-0.38, 2.6], [0.38, 2.6], [0.38, 2.76], [-0.38, 2.76]], INK.plaster, { depth: DEPTH * 0.7 }); } },
    }));
  },
};

// ---- the concrete pole and the transformer ----------------------------------------------------------------------

/** The two planes of a pole are cut chunky (toy proportions, a stem ~7 % of its height) and turned to 45 deg off the lens, so a pole is never a sliver. */
const POLE = { base: 0.84, top: 0.58 } as const;

function poleOutline(h: number, arm: boolean, box: boolean): Pt[] {
  return footed(fromDrawing((g) => {
    g.fillStyle = '#000';
    fillLimb(g, 0, 0, 0, h * 0.5, 0, h, POLE.base, POLE.top);
    if (arm) { draw2.rect(g, -1.6, h - 0.62, 3.2, 0.42, 0.1); for (const x of [-1.2, 0, 1.2]) { draw2.ell(g, x, h - 0.1, 0.22, 0.26); draw2.ell(g, x, h + 0.26, 0.16, 0.19); } }
    if (box) { draw2.rect(g, -1.1, h * 0.52, 2.2, 1.7, 0.25); draw2.ell(g, 0, h * 0.52 + 1.85, 0.8, 0.24); for (const x of [-0.6, 0, 0.6]) draw2.ell(g, x, h * 0.52 + 2.15, 0.14, 0.22); }
  }, { w: 4.4, h: h + 1.2, res: 64, simplify: 1, name: 'pole' }));
}

function paintPole(h: number, seed: number, o: { arm: boolean; box: boolean }): Paint {
  return (P: Print) => {
    P.gradient(tone(INK.rcc, 0.06), tone(INK.rcc, -0.1), 0.6);
    P.felt(0.9);
    P.layer((g) => { for (let y = 0.8; y < h - 1; y += 1.4) g.fillRect(-0.3, y, 0.6, 0.12); }, tone(INK.rcc, -0.22), { depth: DEPTH * 0.6, lip: 0.5 }); // formwork joints
    P.layer([[-0.4, 1.5], [0.4, 1.5], [0.4, 2.1], [-0.4, 2.1]], INK.plaster, { depth: DEPTH * 0.8 });                                                  // a whitewashed band
    P.layer(rrect(-0.22, 2.9, 0.22, 3.4, 0.06), INK.flagBlue, { depth: DEPTH * 0.7 });                                                                       // a small blue plate
    if (o.arm) {
      P.layer([[-1.65, h - 0.66], [1.65, h - 0.66], [1.65, h - 0.16], [-1.65, h - 0.16]], INK.timber, { rim: 0.5, depth: DEPTH });
      // printed insulators: stacked cream discs on blue-grey cups, three on the arm
      P.layer((g) => { for (const x of [-1.2, 0, 1.2]) { g.beginPath(); g.ellipse(x, h - 0.1, 0.22, 0.26, 0, 0, Math.PI * 2); g.fill(); } }, '#6F93B2', { rim: 0.4, depth: DEPTH });
      P.layer((g) => { for (const x of [-1.2, 0, 1.2]) { g.beginPath(); g.ellipse(x, h + 0.26, 0.16, 0.19, 0, 0, Math.PI * 2); g.fill(); } }, INK.plaster, { depth: DEPTH * 0.8 });
    }
    if (o.box) {
      const y0 = h * 0.52;
      P.layer(rrect(-1.1, y0, 1.1, y0 + 1.7, 0.25), INK.steel, { rim: 0.6, depth: DEPTH });
      P.layer((g) => { for (let i = 0; i < 6; i++) g.fillRect(-0.92 + i * 0.33, y0 + 0.18, 0.17, 1.34); }, INK.steelDark, { depth: DEPTH * 0.7, lip: 0.5 });  // cooling fins
      P.layer(ellipse(0, y0 + 1.85, 0.8, 0.24), INK.flagBlue, { rim: 0.6, depth: DEPTH });                                                                         // the lid
      P.layer((g) => { for (const x of [-0.6, 0, 0.6]) { g.beginPath(); g.ellipse(x, y0 + 2.15, 0.14, 0.22, 0, 0, Math.PI * 2); g.fill(); } }, INK.plaster, { depth: DEPTH * 0.8 });
      P.layer(rrect(-0.3, y0 + 0.6, 0.3, y0 + 1.1, 0.08), INK.marigold, { depth: DEPTH * 0.6 });                                                                // a marigold hazard plate
    }
    void seed;
    P.innerShade('#3a2c20', { alpha: 0.28, blurPx: 8 });
  };
}

const powerpole: Builder = {
  crossTurn: POLE_TURN,
  contact: { rx: 1.2, rz: 2.6, shift: 1.4 },
  build(ctx: BuildCtx) {
    const r = rngOf(ctx.seed), h = 8.2 * range(r, 0.94, 1.06);
    return root(crossCard(poleOutline(h, true, false), {
      paint: paintPole(h, ctx.seed, { arm: true, box: false }), paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 80, contact: CONTACT, back: 'mirror',
      second: { pts: poleOutline(h, false, false), paint: paintPole(h, ctx.seed + 3, { arm: false, box: false }) },
    }));
  },
};

const transformer: Builder = {
  crossTurn: POLE_TURN,
  contact: { rx: 1.3, rz: 2.6, shift: 1.4 },
  build(ctx: BuildCtx) {
    const r = rngOf(ctx.seed), h = 7.2 * range(r, 0.95, 1.05);
    return root(crossCard(poleOutline(h, false, true), {
      paint: paintPole(h, ctx.seed, { arm: false, box: true }), paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 80, contact: CONTACT, back: 'mirror',
      second: { pts: poleOutline(h, false, true), paint: paintPole(h, ctx.seed + 3, { arm: false, box: true }) },
    }));
  },
};

// ---- the water tank ----------------------------------------------------------------------------------------------

const TANK_BANDS = [INK.marigold, INK.flagBlue, INK.flagWhite] as const;

const waterTank: Builder = {
  build(ctx: BuildCtx) {
    const r = rngOf(ctx.seed), rad = 0.58 * range(r, 0.92, 1.1), h = 1.2 * range(r, 0.92, 1.1), band = TANK_BANDS[ctx.variant % 3]!;
    const wall: Paint = (P) => {
      P.gradient('#3A332D', '#26211D', 0.3);
      P.felt(0.7);
      P.layer((g) => { for (const y of [0.18, 0.5, 0.82]) g.fillRect(0, y * h, rad, 0.09); }, '#4E4640', { depth: DEPTH * 0.7, lip: 0.6 });   // moulded ribs
      P.layer([[0, h * 0.6], [rad, h * 0.6], [rad, h * 0.6 + 0.12], [0, h * 0.6 + 0.12]], band, { depth: DEPTH * 0.7 });                    // the maker's stripe
      P.innerShade('#0f0c0a', { alpha: 0.3, blurPx: 6 });
    };
    const lid: Paint = (P) => {
      P.fill(INK.plaster); P.felt(0.6);
      P.layer((g) => { g.beginPath(); g.arc(0, rad * 0.866, rad * 0.62, 0, Math.PI * 2); g.fill(); }, tone(INK.plaster, -0.07), { rim: 0.7, depth: DEPTH });
      P.layer((g) => { g.beginPath(); g.arc(0, rad * 0.866, rad * 0.22, 0, Math.PI * 2); g.fill(); }, '#3A332D', { depth: DEPTH });
    };
    const fp = shape.ngon(6, rad, { phase: 0 });
    return prismFold(fp, { h, roof: 'flat', paper: ctx.paper, seed: ctx.seed, thickness: THICK, edgeWidth: EDGE, paints: { wall, roof: lid }, print: { pxPerUnit: 140 }, center: true, rimLight: [-0.55, 0.83] });
  },
};

// ---- rebar combs ---------------------------------------------------------------------------------------------------

function rebarOutline(r: () => number): Pt[] {
  const n = 5, w = 1.2, rod = 0.16, gap = (w - n * rod) / (n - 1), top = 1.55;
  const pts: Pt[] = [[-w / 2 - 0.05, 0], [w / 2 + 0.05, 0], [w / 2 + 0.05, 0.3]];
  for (let i = n - 1; i >= 0; i--) {
    const x1 = w / 2 - i * (rod + gap), x0 = x1 - rod, h = top * (0.85 + 0.15 * r());
    pts.push([x1, 0.3], [x1, h - rod / 2], [x1 - rod * 0.15, h + 0.02], [(x0 + x1) / 2, h + rod * 0.25], [x0 + rod * 0.15, h + 0.02], [x0, h - rod / 2], [x0, 0.3]);
  }
  pts.push([-w / 2 - 0.05, 0.3]);
  return pts;
}

function paintRebar(seed: number, cap: string): Paint {
  return (P: Print) => {
    const r = rngOf(seed);
    P.gradient(tone(INK.rcc, 0.04), tone(INK.rcc, -0.1), 0.5);
    P.felt(0.9);
    P.layer((g) => { for (let i = 0; i < 5; i++) { const x = -0.6 + i * 0.26; g.fillRect(x, 0.2, 0.16, 1.28 * (0.85 + 0.1 * r())); } }, '#9A5236', { depth: DEPTH * 0.8, lip: 0.6 });  // the rods, rust
    P.layer((g) => { for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-0.52 + i * 0.26, 1.38 + r() * 0.08, 0.105, 0, Math.PI * 2); g.fill(); } }, cap, { depth: DEPTH * 0.7 });  // safety caps
    P.layer([[-0.66, 0], [0.66, 0], [0.66, 0.3], [-0.66, 0.3]], tone(INK.rcc, 0.1), { rim: 0.6, depth: DEPTH });                                          // the concrete stub
    P.layer((g) => { for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-0.4 + i * 0.27, 0.15, 0.04, 0, Math.PI * 2); g.fill(); } }, tone(INK.rcc, -0.25), { depth: DEPTH * 0.4 });
  };
}

const rebar: Builder = {
  crossTurn: 0.3,
  build(ctx: BuildCtx) {
    const cap = [INK.marigold, INK.flagBlue, INK.flagWhite][ctx.variant % 3]!;
    return root(crossCard(rebarOutline(rngOf(ctx.seed)), {
      paint: paintRebar(ctx.seed, cap), paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 140, contact: CONTACT, back: 'mirror',
      second: { pts: rebarOutline(rngOf(ctx.seed + 9)), paint: paintRebar(ctx.seed + 9, cap) },
    }));
  },
};

// ---- rooftop clutter and parapet pots -----------------------------------------------------------------------------

/** A drawing cut and printed as layers (every fill its own cut-paper layer): the shared route of the multi-part pieces. */
export function drawnPiece(draw: (g: CanvasRenderingContext2D, ink: (c: string, how?: 'print') => string) => void, w: number, h: number, seed: number, res = 90): [Pt[], Paint] {
  const pts = footed(fromDrawing((g) => draw(g, (_c, how) => (how === 'print' ? 'rgba(0,0,0,0)' : '#000')), { w, h, res, simplify: 0.9, name: `piece${seed}` }));
  const paint: Paint = (P) => {
    P.parts((g, ink) => draw(g, ink), { depth: DEPTH });
    P.marks('dot', { color: '#2a1608', alpha: 0.1, size: 0.02, density: 0.4 });
    P.innerShade('#3a2010', { alpha: 0.28, blurPx: 7 });
  };
  return [pts, paint];
}

const CRATE = ['#B98753', '#A8744A', '#C99A62'] as const;

const rooftopClutter: Builder = {
  build(ctx: BuildCtx) {
    const v = ctx.variant, w = 2.6;
    const draw = (g: CanvasRenderingContext2D, ink: (c: string, how?: 'print') => string) => {
      const R = rngOf(ctx.seed);
      g.fillStyle = ink(tone(INK.rcc, -0.04)); draw2.rect(g, -1.4, 0, 2.8, 0.16, 0.04);               // the roof lip that holds the pieces together
      g.fillStyle = ink(INK.rcc); draw2.rect(g, -1.35, 0, 1.2, 1.35, 0.08);                          // the stair hood
      g.fillStyle = ink(tone(INK.rcc, 0.1)); draw2.rect(g, -1.45, 1.25, 1.4, 0.18, 0.05);            // its cornice
      g.fillStyle = ink(INK.timber, 'print'); draw2.rect(g, -1.05, 0, 0.5, 0.85, 0.04);               // the door
      if (v % 2 === 0) {                                                                                // a dish
        g.fillStyle = ink(INK.plaster); draw2.ell(g, 0.45, 0.95, 0.5, 0.5);
        g.fillStyle = ink('#BDB29B', 'print'); draw2.ell(g, 0.5, 0.97, 0.34, 0.34);
        g.fillStyle = ink(INK.steel); draw2.rect(g, 0.38, 0, 0.22, 0.5, 0.04);
      } else {                                                                                          // a rack of laundry
        g.fillStyle = ink(INK.steel); draw2.rect(g, 0.05, 0, 0.18, 1.2, 0.04); draw2.rect(g, 1.0, 0, 0.18, 1.2, 0.04); draw2.rect(g, 0.05, 1.05, 1.13, 0.16, 0.05);
        ([[0.3, INK.marigold], [0.52, INK.flagBlue], [0.74, INK.flagWhite], [0.95, INK.flagRed]] as [number, string][]).forEach(([x, c]) => { g.fillStyle = ink(c); draw2.rect(g, x, 0.45, 0.2, 0.62, 0.03); });
      }
      for (let i = 0; i < 2 + (v % 2); i++) { g.fillStyle = ink(CRATE[Math.floor(R() * 3)]!); draw2.rect(g, -0.1 + i * 0.52, 0, 0.5, 0.38, 0.04); }   // crates in front
      g.fillStyle = ink(INK.flagBlue); draw2.ell(g, 1.1 - (v % 2) * 0.1, 0.19, 0.19, 0.19);                                                                  // a blue drum
    };
    const [pts, paint] = drawnPiece(draw, w + 0.4, 1.7, ctx.seed);
    return root(fanCard(pts, { paint, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 130, contact: CONTACT, back: 'mirror', rear: { scale: 1.1, shift: 0.18, dz: -0.35, tone: 0.9 } }));
  },
};

const parapetPots: Builder = {
  build(ctx: BuildCtx) {
    const n = 4 + (ctx.variant % 2), flower = [INK.marigold, INK.flagWhite, INK.marigoldLight, INK.flagRed][ctx.variant % 4]!;
    const draw = (g: CanvasRenderingContext2D, ink: (c: string, how?: 'print') => string) => {
      const R = rngOf(ctx.seed + 4);
      g.fillStyle = ink(INK.rcc); draw2.rect(g, -1.05, 0, 2.1, 0.3, 0.06);                          // the parapet coping
      for (let i = 0; i < n; i++) {
        const x = -0.82 + (i / (n - 1)) * 1.64, s = 0.82 + R() * 0.3;
        g.fillStyle = ink(i % 2 ? '#B8643E' : '#A35435'); draw2.ell(g, x, 0.3 + 0.2 * s, 0.2 * s, 0.22 * s);
        g.fillStyle = ink('#D9A06E', 'print'); draw2.rect(g, x - 0.16 * s, 0.3 + 0.38 * s, 0.32 * s, 0.07, 0.02);
        g.fillStyle = ink(INK.leafMid); draw2.ell(g, x, 0.3 + 0.5 * s, 0.22 * s, 0.2 * s);
        g.fillStyle = ink(flower); for (let k = 0; k < 3; k++) draw2.ell(g, x + (k - 1) * 0.12 * s, 0.3 + 0.74 * s + (k % 2) * 0.03, 0.065 * s, 0.065 * s);
      }
    };
    const [pts, paint] = drawnPiece(draw, 2.4, 1.2, ctx.seed, 110);
    return root(fanCard(pts, { paint, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 140, contact: CONTACT, back: 'mirror', rear: { scale: 1.08, shift: 0.15, dz: -0.3, tone: 0.9 } }));
  },
};

export const STREET_BUILDERS: Record<string, Builder> = {
  streetlight, powerpole, transformer, water_tank: waterTank, rebar, rooftop_clutter: rooftopClutter, parapet_pots: parapetPots,
};
