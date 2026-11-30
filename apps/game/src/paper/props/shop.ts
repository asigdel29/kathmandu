/**
 * What hangs on a shopfront: the striped awning (a folded card swung out from the wall), the blank sign board in marigold
 * or prayer-flag blue (ornament only, no lettering), the roller shutter, the marigold garland across the lane and the
 * billboard on its posts.
 */
import * as THREE from 'three';
import { crossCard } from '../lib/paperkit-3d.js';
import { draw2, fromDrawing } from '../lib/paperkit-2d.js';
import type { Builder } from './kinds.ts';
import { card, CONTACT, DEPTH, EDGE, footed, INK, mounted, range, rngOf, rrect, THICK, tone, type BuildCtx, type G, type Paint, type Pt, type Print } from './ink.ts';
import { drawnPiece } from './street.ts';

const root = (...children: THREE.Object3D[]): THREE.Group => { const g = new THREE.Group(); g.add(...children); return g; };

// ---- the awning ---------------------------------------------------------------------------------------------------

const AWNING_PAIRS: [string, string][] = [[INK.marigold, INK.plaster], [INK.flagBlue, INK.plaster], [INK.brick, INK.plaster], [INK.flagGreen, INK.plaster]];
/** The awning hangs from its mounting line at this height and swings out this far (the old model's envelope). */
const AWNING = { top: 2.98, drop: 0.86, out: 1.33 } as const;

/** The awning card in its own frame: the mounting line along y = 0, hanging down to a scalloped hem. */
export function awningOutline(w: number, len: number, scallops: number): Pt[] {
  const rs = w / scallops / 2, pts: Pt[] = [[-w / 2, 0], [w / 2, 0], [w / 2, -len + rs]];
  for (let i = 0; i < scallops; i++) {
    const cx = w / 2 - rs - i * 2 * rs;
    for (let k = 1; k <= 6; k++) { const a = (k / 6) * Math.PI; pts.push([cx + Math.cos(a) * rs, -len + rs - Math.sin(a) * rs]); }
  }
  pts.push([-w / 2, -len + rs]);
  return pts;
}

const awning: Builder = {
  hingeY: AWNING.top,
  flat: Math.atan2(AWNING.out, AWNING.drop),
  sway: { amp: 0.035, hz: 0.42, y0: AWNING.top, from: 'top', ripple: 0.8 },
  build(ctx: BuildCtx) {
    const r = rngOf(ctx.seed), [acc, base] = AWNING_PAIRS[ctx.variant % 4]!;
    const w = 2.56, len = Math.hypot(AWNING.drop, AWNING.out), scallops = ctx.variant % 2 ? 8 : 10, sw = w / (scallops * 2);
    const paint: Paint = (P) => {
      P.fill(base); P.felt(0.8);
      P.layer((g) => { for (let i = 0; i < scallops; i++) g.fillRect(-w / 2 + (i * 2 + 0.5) * sw * 1.0, -len, sw * 2, len); }, acc, { depth: DEPTH * 0.8, lip: 0.7 });  // the stripes
      P.layer((g) => { for (let i = 0; i < scallops; i++) { g.beginPath(); g.arc(-w / 2 + (i * 2 + 1.5) * sw, -len + sw * 1.0, sw, 0, Math.PI); g.fill(); } }, acc, { depth: DEPTH * 0.8 }); // the scalloped valance, in the stripe colour
      P.layer((g) => { for (let i = 0; i < scallops; i++) { g.beginPath(); g.arc(-w / 2 + (i * 2 + 0.5) * sw, -len + sw * 1.0, sw, 0, Math.PI); g.fill(); } }, base, { depth: DEPTH * 0.8 });
      P.layer([[-w / 2, -0.16], [w / 2, -0.16], [w / 2, 0], [-w / 2, 0]], INK.brickDeep, { depth: DEPTH, rim: 0.4 });                      // the mounting board
      P.draw((g) => { g.fillStyle = 'rgba(46,37,32,0.18)'; for (let i = 0; i < scallops; i++) g.fillRect(-w / 2 + (i * 2 + 1) * sw - 0.012, -len + 0.4, 0.024, len - 0.5); }); // pleats
      void r;
      P.innerShade('#3a2010', { alpha: 0.25, blurPx: 8 });
    };
    const c = card(awningOutline(w, len, scallops), paint, ctx, { ...mounted, folds: ['top'], pxPerUnit: 120, thickness: THICK * 0.8 });
    const g = new THREE.Group(); g.position.y = AWNING.top; g.rotation.x = -Math.atan2(AWNING.out, AWNING.drop);
    g.add(c);
    return root(g);
  },
};

// ---- the sign board -----------------------------------------------------------------------------------------------

interface SignLook { field: string; border: string; ornament: string; rivet: string }
const SIGNS: SignLook[] = [
  { field: INK.marigold, border: INK.plaster, ornament: INK.brickDeep, rivet: INK.plaster },
  { field: INK.flagBlue, border: INK.plaster, ornament: INK.marigoldLight, rivet: INK.plaster },
  { field: INK.plaster, border: INK.brick, ornament: INK.flagBlue, rivet: INK.brickDeep },
  { field: INK.flagGreen, border: INK.plaster, ornament: INK.marigold, rivet: INK.plaster },
  { field: INK.brickDeep, border: INK.gilt, ornament: INK.plaster, rivet: INK.gilt },
];

const sign: Builder = {
  build(ctx: BuildCtx) {
    const L = SIGNS[ctx.variant % SIGNS.length]!, w = 2.0, h = 0.62, r = rngOf(ctx.seed);
    const paint: Paint = (P) => {
      P.fill(L.field); P.felt(0.8);
      P.layer((g) => { g.beginPath(); roundPath(g, -w / 2 + 0.05, 0.05, w / 2 - 0.05, h - 0.05, 0.05); roundPath(g, -w / 2 + 0.12, 0.12, w / 2 - 0.12, h - 0.12, 0.03, true); g.fill('evenodd'); }, L.border, { depth: DEPTH * 0.8, lip: 0.6 });
      // the ornament: a rosette on the left, a row of lozenges on the right (no lettering)
      const cx = -w / 2 + 0.42, cy = h / 2;
      P.layer((g) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * 0.12, cy + Math.sin(a) * 0.12, 0.07, 0.045, a, 0, Math.PI * 2); g.fill(); } g.beginPath(); g.arc(cx, cy, 0.075, 0, Math.PI * 2); g.fill(); }, L.ornament, { depth: DEPTH * 0.7 });
      const n = 3 + (ctx.variant % 2);
      P.layer((g) => { for (let i = 0; i < n; i++) { const x = 0.05 + i * 0.3 + r() * 0.02; g.beginPath(); g.moveTo(x, cy); g.lineTo(x + 0.12, cy + 0.12); g.lineTo(x + 0.24, cy); g.lineTo(x + 0.12, cy - 0.12); g.closePath(); g.fill(); } }, L.ornament, { depth: DEPTH * 0.7 });
      P.layer((g) => { for (const [x, y] of [[-w / 2 + 0.085, 0.085], [w / 2 - 0.085, 0.085], [-w / 2 + 0.085, h - 0.085], [w / 2 - 0.085, h - 0.085]] as [number, number][]) { g.beginPath(); g.arc(x, y, 0.03, 0, Math.PI * 2); g.fill(); } }, L.rivet, { depth: DEPTH * 0.5 });
      P.innerShade('#3a2010', { alpha: 0.22, blurPx: 6 });
    };
    const g = new THREE.Group(); g.position.y = 2.7;
    g.add(card(rrect(-w / 2, 0, w / 2, h, 0.08), paint, ctx, { ...mounted, pxPerUnit: 130, thickness: THICK * 0.8 }));
    return root(g);
  },
};

function roundPath(g: G, x0: number, y0: number, x1: number, y1: number, k: number, reverse = false): void {
  const p = rrect(x0, y0, x1, y1, k);
  const list = reverse ? [...p].reverse() : p;
  list.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

// ---- the roller shutter ---------------------------------------------------------------------------------------------

const SHUTTERS = ['#B5BEC2', '#6C93C0', '#C97C6C', '#9CB894'] as const;

const shutter: Builder = {
  build(ctx: BuildCtx) {
    const col = SHUTTERS[ctx.variant % 4]!, open = ctx.variant % 2 === 1, w = 2.6, h = 2.8, r = rngOf(ctx.seed);
    const hood = 0.38, up = open ? 1.35 : 0;     // an open shutter is rolled half up
    const outline: Pt[] = [[-w / 2 - 0.12, 0], [w / 2 + 0.12, 0], [w / 2 + 0.12, h], [-w / 2 - 0.12, h]];
    const paint: Paint = (P) => {
      P.fill(tone(INK.plaster, -0.08)); P.felt(0.8);
      P.layer(rrect(-w / 2, 0, w / 2, h - hood, 0.03), INK.timber, { depth: DEPTH, lip: 0.5 });                                       // the opening's frame
      if (open) {
        P.layer(rrect(-w / 2 + 0.06, 0.06, w / 2 - 0.06, h - hood - up, 0.02), '#2c2420', { depth: DEPTH * 0.6 });                  // the shop inside, dark
        P.layer((g) => { for (let i = 0; i < 9; i++) { g.fillStyle = [INK.marigold, INK.flagBlue, INK.flagWhite, INK.flagRed][Math.floor(r() * 4)]!; g.fillRect(-w / 2 + 0.2 + i * 0.26, 0.55 + (i % 2) * 0.55, 0.18, 0.28); } }, INK.marigold, { depth: DEPTH * 0.7 }); // goods on shelves
        P.layer([[-w / 2 + 0.06, 0.48], [w / 2 - 0.06, 0.48], [w / 2 - 0.06, 0.53], [-w / 2 + 0.06, 0.53]], INK.bark, { depth: DEPTH * 0.5 });
        P.layer([[-w / 2 + 0.06, 1.03], [w / 2 - 0.06, 1.03], [w / 2 - 0.06, 1.08], [-w / 2 + 0.06, 1.08]], INK.bark, { depth: DEPTH * 0.5 });
      }
      const top = h - hood, bottom = open ? top - up : 0.06 + 0, y0 = open ? top - up : 0.06;
      P.layer(rrect(-w / 2 + 0.06, y0, w / 2 - 0.06, top, 0.02), col, { depth: DEPTH, lip: 0.7, rim: 0.3 });                           // the slats
      P.layer((g) => { for (let y = y0 + 0.07; y < top - 0.05; y += 0.14) g.fillRect(-w / 2 + 0.07, y, w - 0.14, 0.05); }, tone(col, -0.16), { depth: DEPTH * 0.5, lip: 0.4 }); // slat grooves
      P.layer(rrect(-w / 2 - 0.08, h - hood, w / 2 + 0.08, h, 0.04), tone(col, -0.25), { rim: 0.5, depth: DEPTH });                    // the hood box
      P.layer(rrect(-0.2, y0 + 0.2, 0.2, y0 + 0.34, 0.03), INK.marigold, { depth: DEPTH * 0.6 });                                       // the lock plate
      P.layer((g) => { g.beginPath(); g.arc(0, y0 + 0.14, 0.05, 0, Math.PI * 2); g.fill(); }, INK.ink, { depth: DEPTH * 0.4 });
      void bottom;
      P.innerShade('#3a2010', { alpha: 0.25, blurPx: 8 });
    };
    return root(card(outline, paint, ctx, { pxPerUnit: 100 }));
  },
};

// ---- the garland across the lane ------------------------------------------------------------------------------------

const BANNER = { bottom: 5.05, top: 6.65, w: 6.2 } as const;

const banner: Builder = {
  billboard: 0.6, // a card hung across the lane: turned toward the lens once it is more than ~35 deg off face-on, so it is never a sliver
  hingeY: BANNER.top,
  flat: Math.PI / 2 - 0.01,
  sway: { amp: 0.045, hz: 0.33, y0: BANNER.top, from: 'top', ripple: 0.55 },
  build(ctx: BuildCtx) {
    const w = BANNER.w, h = BANNER.top - BANNER.bottom, v = ctx.variant, swags = 3;
    const flowerTones = [[INK.marigold, INK.marigoldLight, INK.marigoldDeep], [INK.marigold, INK.flagWhite, INK.marigoldDeep], [INK.marigoldLight, INK.marigold, INK.flagBlue], [INK.marigold, INK.marigoldDeep, INK.flagWhite]][v % 4]!;
    const curve = (u: number) => h - 0.15 - Math.sin(Math.PI * u) ** 0.9 * (h - 0.55);
    const draw = (g: G, ink: (c: string, how?: 'print') => string) => {
      const R = rngOf(ctx.seed);
      for (let s = 0; s < swags; s++) {
        const x0 = -w / 2 + (s / swags) * w, x1 = -w / 2 + ((s + 1) / swags) * w, n = 12;
        for (let i = 0; i <= n; i++) {                               // leaves between the flowers
          const u = i / n, x = x0 + (x1 - x0) * u, y = curve(u);
          g.fillStyle = ink(INK.leafMid); draw2.ell(g, x, y - 0.12, 0.12, 0.22, (R() - 0.5) * 0.8);
        }
        for (let i = 0; i <= n; i++) {
          const u = i / n, x = x0 + (x1 - x0) * u, y = curve(u) + 0.04;
          g.fillStyle = ink(flowerTones[(i + s) % 3]!); draw2.ell(g, x, y, 0.19, 0.19);
          g.fillStyle = ink(INK.marigoldDeep, 'print'); draw2.ell(g, x, y, 0.05, 0.05);
        }
      }
      for (let s = 0; s <= swags; s++) {                             // a tassel at every post
        const x = -w / 2 + (s / swags) * w;
        g.fillStyle = ink(INK.brick); draw2.rect(g, x - 0.1, h - 0.9, 0.2, 0.7, 0.08);
        g.fillStyle = ink(INK.marigold); draw2.ell(g, x, h - 0.15, 0.2, 0.2);
      }
    };
    const [pts, paint] = drawnPiece(draw, w + 0.5, h + 0.1, ctx.seed, 60);
    const g = new THREE.Group(); g.position.y = BANNER.bottom;
    g.add(card(pts.map(([x, y]) => [x, y < 0.03 ? 0.03 : y] as Pt), paint, ctx, { ...mounted, pxPerUnit: 100, thickness: THICK * 0.6, edgeWidth: EDGE * 0.7 }));
    return root(g);
  },
};

// ---- the billboard -------------------------------------------------------------------------------------------------

const BOARDS = [[INK.flagBlue, INK.plaster, INK.marigold], [INK.marigold, INK.plaster, INK.brickDeep], [INK.plaster, INK.brick, INK.flagBlue]] as const;

const billboard: Builder = {
  crossTurn: 0.3, // the board and its post stand 45 deg +- off the lens: neither is edge-on from any heading
  build(ctx: BuildCtx) {
    const [field, border, orn] = BOARDS[ctx.variant % 3]!, w = 6.2, top = 8.2, low = 5.0;
    const pts = footed(fromDrawing((g) => { g.fillStyle = '#000'; draw2.rect(g, -w / 2, low, w, top - low, 0.15); draw2.rect(g, -2.0, 0, 0.5, low + 0.2, 0.05); draw2.rect(g, 1.5, 0, 0.5, low + 0.2, 0.05); }, { w: w + 0.4, h: top + 0.2, res: 40, simplify: 1, name: 'billboard' }));
    const paint: Paint = (P) => {
      P.fill(INK.steelDark); P.felt(0.8);
      P.layer(rrect(-w / 2, low, w / 2, top, 0.15), border, { depth: DEPTH, rim: 0.4 });
      P.layer(rrect(-w / 2 + 0.2, low + 0.2, w / 2 - 0.2, top - 0.2, 0.1), field, { depth: DEPTH, lip: 0.6 });
      P.layer((g) => { for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, cx = 0, cy = (low + top) / 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * 0.55, cy + Math.sin(a) * 0.55, 0.28, 0.17, a, 0, Math.PI * 2); g.fill(); } }, orn, { depth: DEPTH * 0.8 });
      P.layer((g) => { g.beginPath(); g.arc(0, (low + top) / 2, 0.3, 0, Math.PI * 2); g.fill(); }, border, { depth: DEPTH * 0.7 });
      P.layer((g) => { for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(-w / 2 + 0.1 + i * ((w - 0.2) / 15), low + 0.1, 0.045, 0, Math.PI * 2); g.arc(-w / 2 + 0.1 + i * ((w - 0.2) / 15), top - 0.1, 0.045, 0, Math.PI * 2); g.fill(); } }, tone(border, -0.1), { depth: DEPTH * 0.4 });
      P.layer([[-2.0, 0], [-1.5, 0], [-1.5, low], [-2.0, low]], INK.timber, { depth: DEPTH * 0.7 });
      P.layer([[1.5, 0], [2.0, 0], [2.0, low], [1.5, low]], INK.timber, { depth: DEPTH * 0.7 });
      P.innerShade('#1f1a16', { alpha: 0.25, blurPx: 10 });
    };
    const side = footed(fromDrawing((g) => { g.fillStyle = '#000'; draw2.rect(g, -0.28, 0, 0.56, low + 0.2, 0.05); draw2.rect(g, -0.5, 0, 1.0, 0.35, 0.05); }, { w: 1.4, h: low + 0.4, res: 60, name: 'billboard-post' }));
    return root(crossCard(pts, {
      paint, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 55, contact: CONTACT, back: 'mirror', halves: 'back', angle: 62,
      second: { pts: side, paint: (P: Print) => { P.fill(INK.timber); P.felt(0.8); P.layer([[-0.5, 0], [0.5, 0], [0.5, 0.35], [-0.5, 0.35]], INK.rcc, { rim: 0.6, depth: DEPTH }); } },
    }));
  },
};

void range;

export const SHOP_BUILDERS: Record<string, Builder> = { awning, sign, shutter, banner, billboard };
