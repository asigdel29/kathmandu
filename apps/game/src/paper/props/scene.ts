/**
 * The street's little scenes: the wayside shrine (a stepped relief with a bell, a butter lamp and a tika smear), the
 * string of prayer flags, the vendor cart, the parked-motorbike cluster, the rubbish pile and the puddle on the page.
 */
import * as THREE from 'three';
import { crossCard, extrudedLayerStack, fanCard } from '../lib/paperkit-3d.js';
import { draw2, fromDrawing, printCard } from '../lib/paperkit-2d.js';
import type { Builder } from './kinds.ts';
import { card, CONTACT, DEPTH, EDGE, ellipse, footed, INK, mounted, range, rngOf, rrect, THICK, tone, type BuildCtx, type G, type Paint, type Pt, type Print } from './ink.ts';
import { drawnPiece } from './street.ts';

const root = (...children: THREE.Object3D[]): THREE.Group => { const g = new THREE.Group(); g.add(...children); return g; };
type Ink = (c: string, how?: 'print') => string;

// ---- the shrine -----------------------------------------------------------------------------------------------------

const SHRINE_W = 1.5, SHRINE_H = 2.1;
const VERMILION = '#C0432E';

/** The shrine's silhouette, centred on the origin: an arched niche frame (a round, a pointed or a stepped crown). */
export function shrineShape(variant: number): Pt[] {
  const w = SHRINE_W, h = SHRINE_H, hw = w / 2, hh = h / 2, pts: Pt[] = [[hw, -hh], [hw, hh - hw]];
  if (variant % 3 === 0) { for (let i = 1; i <= 14; i++) { const a = (i / 14) * Math.PI; pts.push([Math.cos(a) * hw, hh - hw + Math.sin(a) * hw]); } }          // a round arch
  else if (variant % 3 === 1) { pts.push([hw, hh - 0.35], [hw * 0.72, hh - 0.35], [hw * 0.72, hh - 0.18], [hw * 0.4, hh - 0.18], [hw * 0.4, hh], [-hw * 0.4, hh], [-hw * 0.4, hh - 0.18], [-hw * 0.72, hh - 0.18], [-hw * 0.72, hh - 0.35], [-hw, hh - 0.35]); } // a stepped crown
  else { for (let i = 1; i <= 14; i++) { const t = i / 14, a = t * Math.PI; pts.push([Math.cos(a) * hw * (1 - 0.12 * Math.sin(a) ** 3), hh - hw + Math.sin(a) ** 0.8 * hw * 1.15]); } }       // a pointed trefoil
  if (variant % 3 === 1) pts.push([-hw, hh - hw]);
  pts.push([-hw, -hh]);
  return pts;
}

const SHRINE_BODY: [string, string][] = [[INK.brick, INK.brickDeep], [INK.plaster, INK.brick], [INK.brickDeep, INK.timber]];

function layerCanvas(paper: BuildCtx['paper'], seed: number, paint: Paint): HTMLCanvasElement {
  const box: Pt[] = [[-SHRINE_W / 2, -SHRINE_H / 2], [SHRINE_W / 2, -SHRINE_H / 2], [SHRINE_W / 2, SHRINE_H / 2], [-SHRINE_W / 2, SHRINE_H / 2]];
  return printCard(box, { pxPerUnit: 110, sheet: paper.sheet, seed, paint, effects: 1, bleed: '#d9c8a8' }).canvas as HTMLCanvasElement;
}

const shrine: Builder = {
  billboard: 0.7,
  glow: { color: '#FFB347', gain: 1.6 },
  build(ctx: BuildCtx) {
    const v = ctx.variant, [body, deep] = SHRINE_BODY[v % 3]!, shapePts = shrineShape(v), W = SHRINE_W, H = SHRINE_H;
    const bricks = (P: Print, c: string, cols: string[]) => {
      const r = rngOf(ctx.seed + 3);
      P.fill(c); P.felt(0.8);
      P.layer((g) => { for (let row = 0; row < 14; row++) { const y = -H / 2 + 0.05 + row * 0.15, off = row % 2 ? 0.14 : 0; for (let x = -W / 2 - 0.1 + off; x < W / 2; x += 0.28) { g.fillStyle = cols[Math.floor(r() * cols.length)]!; g.fillRect(x, y, 0.25, 0.115); } } }, cols[0]!, { depth: DEPTH * 0.5, lip: 0.5 });
    };
    const plinth: Paint = (P) => {
      P.fill(INK.plaster); P.felt(0.7);
      P.layer((g) => { for (let y = -H / 2; y < H / 2; y += 0.42) for (let x = -W / 2 + ((Math.round(y * 10) % 2) ? 0.35 : 0); x < W / 2; x += 0.7) g.fillRect(x + 0.02, y + 0.02, 0.66, 0.38); }, tone(INK.plaster, -0.07), { depth: DEPTH * 0.5 });
      P.layer((g) => { for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-0.3 + i * 0.2 + (i % 2) * 0.03, -H / 2 + 0.2, 0.05 + (i % 2) * 0.02, 0, Math.PI * 2); g.fill(); } }, VERMILION, { depth: DEPTH * 0.6 });  // tika smeared on the step
      P.layer((g) => { for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(0.1 + i * 0.12, -H / 2 + 0.34 - (i % 2) * 0.06, 0.04, 0, Math.PI * 2); g.fill(); } }, INK.marigold, { depth: DEPTH * 0.6 });     // petals
    };
    const outer: Paint = (P) => bricks(P, body, [body, tone(body, -0.06), tone(body, 0.05)]);
    const inner: Paint = (P) => {
      bricks(P, deep, [deep, tone(deep, -0.08), tone(deep, 0.06)]);
      P.layer((g) => { g.beginPath(); g.arc(0, 0.2, 0.52, Math.PI, 0); g.lineTo(0.52, -0.3); g.lineTo(-0.52, -0.3); g.closePath(); g.fill(); }, INK.gilt, { depth: DEPTH * 0.7, lip: 0.5 });  // the gilt arch (a toran) round the niche
    };
    const niche: Paint = (P) => {
      P.fill('#2E2520'); P.felt(0.7);
      P.layer((g) => { g.beginPath(); g.arc(0, -0.12, 0.17, 0, Math.PI * 2); g.fill(); }, INK.gilt, { depth: DEPTH * 0.7 });                                            // the deity's head
      P.layer([[-0.34, -0.9], [0.34, -0.9], [0.24, -0.3], [-0.24, -0.3]], INK.marigold, { depth: DEPTH * 0.7 });                                                          // the robe
      P.layer((g) => { for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(-0.3 + i * 0.1, -0.42 - Math.sin((i / 6) * Math.PI) * -0.0 - (i % 2) * 0.05, 0.05, 0, Math.PI * 2); g.fill(); } }, INK.marigoldLight, { depth: DEPTH * 0.6 }); // a garland
      P.layer((g) => { g.beginPath(); g.ellipse(0, -0.02, 0.035, 0.05, 0, 0, Math.PI * 2); g.fill(); }, VERMILION, { depth: DEPTH * 0.5 });                              // the tika on the forehead
      P.layer((g) => { g.beginPath(); g.arc(0, -0.12, 0.28, 0, Math.PI * 2); g.fill(); }, tone('#2E2520', 0.08), { depth: DEPTH * 0.4, shadow: 0.3 });
    };
    const mk = (scale: number, color: string, canvas: HTMLCanvasElement, depth: number) => ({ scale, color, depth, faceCanvas: canvas });
    const d = THICK * 1.2;
    const stack = extrudedLayerStack(shapePts, {
      paper: ctx.paper, seed: ctx.seed, bevel: 0.004,
      layers: [mk(1, INK.plaster, layerCanvas(ctx.paper, ctx.seed, plinth), d), mk(0.9, body, layerCanvas(ctx.paper, ctx.seed + 1, outer), d), mk(0.74, deep, layerCanvas(ctx.paper, ctx.seed + 2, inner), d), mk(0.54, '#2E2520', layerCanvas(ctx.paper, ctx.seed + 3, niche), d)],
    });
    const holder = new THREE.Group(); holder.position.y = H / 2; holder.add(stack);
    // the bell: a gilt dome hung in front of the arch, and a butter lamp on the step
    const bellPts: Pt[] = [[-0.06, 0.55], [0.06, 0.55], [0.12, 0.45], [0.25, 0.3], [0.28, 0.08], [0.32, 0], [-0.32, 0], [-0.28, 0.08], [-0.25, 0.3], [-0.12, 0.45]];
    const bell = card(bellPts, (P) => {
      P.fill(INK.gilt); P.felt(0.7);
      P.layer(rrect(-0.33, 0, 0.33, 0.1, 0.03), tone(INK.gilt, -0.18), { depth: DEPTH * 0.7 });
      P.layer((g) => { g.beginPath(); g.arc(0, 0.28, 0.12, 0, Math.PI * 2); g.fill(); }, tone(INK.gilt, 0.12), { depth: DEPTH * 0.7 });
      P.innerShade('#4a3410', { alpha: 0.3, blurPx: 6 });
    }, ctx, { ...mounted, pxPerUnit: 150, thickness: THICK * 0.9 });
    bell.position.set(0, H - 0.95, 0.31);
    const lampPts: Pt[] = [[-0.16, 0], [0.16, 0], [0.19, 0.1], [0.1, 0.17], [0.07, 0.3], [0, 0.4], [-0.07, 0.3], [-0.1, 0.17], [-0.19, 0.1]];
    const lamp = card(lampPts, (P) => {
      P.fill(INK.brick); P.felt(0.6);
      P.layer(ellipse(0, 0.27, 0.07, 0.13, 14), '#FFC25A', { lip: 0.4, depth: DEPTH * 0.5 });
      P.glow((g) => { g.beginPath(); g.ellipse(0, 0.27, 0.07, 0.13, 0, 0, Math.PI * 2); g.fill(); });
    }, ctx, { pxPerUnit: 200, thickness: THICK * 0.9, edgeWidth: EDGE * 0.6 });
    lamp.position.set(0.28, 0.07, 0.31);
    return root(holder, bell, lamp);
  },
};

// ---- prayer flags --------------------------------------------------------------------------------------------------

const FLAGS = [INK.flagBlue, INK.flagWhite, INK.flagRed, INK.flagGreen, INK.flagYellow] as const;
const FLAG = { w: 8.5, h: 3.65 } as const;

const prayerFlags: Builder = {
  billboard: 0.6, // turned toward the lens once it is more than ~35 deg off face-on: the string and its two poles are never a sliver
  sway: { amp: 0.11, hz: 0.55, y0: 3.55, from: 'top', ripple: 1.15, xMax: 3.7, wMax: 1.2 },
  build(ctx: BuildCtx) {
    const v = ctx.variant, r = rngOf(ctx.seed), sag = [0.45, 0.62, 0.38][v % 3]!, px = 4.0, top = 3.5;
    const fw = [1.05, 0.95, 1.1][v % 3]!, fh = [0.95, 1.1, 0.85][v % 3]!;
    const stringY = (x: number) => top - sag * (1 - (x / px) ** 2);
    const xs = FLAGS.map((_, i) => (i - 2) * 1.32);
    const draw = (g: G, ink: Ink) => {
      g.fillStyle = ink(INK.timber); draw2.rect(g, -px - 0.14, 0, 0.28, top + 0.1, 0.06); draw2.rect(g, px - 0.14, 0, 0.28, top + 0.1, 0.06);           // the poles
      g.fillStyle = ink(INK.plaster); draw2.ell(g, -px, top + 0.18, 0.2, 0.2); draw2.ell(g, px, top + 0.18, 0.2, 0.2);                                       // their finials
      g.strokeStyle = ink(INK.bark); g.lineWidth = 0.13; g.lineCap = 'round'; g.beginPath();
      for (let i = 0; i <= 24; i++) { const x = -px + (i / 24) * 2 * px; if (i) g.lineTo(x, stringY(x)); else g.moveTo(x, stringY(x)); }
      g.stroke();                                                                                                                                      // the string
      xs.forEach((x, i) => { g.fillStyle = ink(FLAGS[i]!); draw2.rect(g, x - fw / 2, stringY(x) - fh, fw, fh + 0.05, 0.03); });                         // the five flags
    };
    const [pts] = drawnPiece(draw, FLAG.w + 0.8, FLAG.h + 0.6, ctx.seed, 60);
    const paint: Paint = (P) => {
      P.parts((g, ink) => draw(g, ink), { depth: DEPTH * 0.8 });
      P.layer((g) => { xs.forEach((x, i) => { g.fillStyle = i === 1 ? INK.flagBlue : INK.flagWhite; g.beginPath(); g.arc(x, stringY(x) - fh * 0.5, fh * 0.2, 0, Math.PI * 2); g.fill(); }); }, INK.flagWhite, { depth: DEPTH * 0.5 });  // a roundel on each
      P.layer((g) => { xs.forEach((x, i) => { g.fillStyle = tone(FLAGS[i]!, i === 1 ? -0.3 : 0.18); for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + (k % 2 ? 0.3 : -0.3) * fw * 0.5, stringY(x) - fh * (k < 2 ? 0.2 : 0.8), 0.045, 0, Math.PI * 2); g.fill(); } }); }, INK.flagWhite, { depth: DEPTH * 0.4 });
      void r;
    };
    return root(card(footed(pts), paint, ctx, { pxPerUnit: 70, thickness: THICK * 0.7 }));
  },
};

// ---- the vendor cart -------------------------------------------------------------------------------------------------

const CART_COLORS: [string, string][] = [[INK.marigold, INK.plaster], [INK.flagBlue, INK.plaster], [INK.brick, INK.plaster], [INK.flagGreen, INK.plaster]];
const PRODUCE = [[INK.marigold, INK.marigoldLight, INK.marigoldDeep], [INK.flagRed, INK.marigold, INK.flagGreen], [INK.flagGreen, INK.leafLight, INK.marigoldLight], [INK.marigoldLight, INK.flagYellow, INK.flagRed]];

function wheel(g: G, ink: Ink, x: number, y: number, rad: number): void {
  g.fillStyle = ink('#2E2520'); draw2.ell(g, x, y, rad, rad);
  g.fillStyle = ink(INK.timber); draw2.ell(g, x, y, rad * 0.72, rad * 0.72);
  g.fillStyle = ink(INK.plaster); draw2.ell(g, x, y, rad * 0.26, rad * 0.26);
}

const vendorCart: Builder = {
  build(ctx: BuildCtx) {
    const v = ctx.variant, [acc, base] = CART_COLORS[v % 4]!, fruit = PRODUCE[v % 4]!;
    const side = (g: G, ink: Ink) => {
      const R = rngOf(ctx.seed);
      g.fillStyle = ink(INK.bark); draw2.rect(g, -1.95, 0.95, 1.0, 0.16, 0.05); draw2.rect(g, 0.75, 0.0, 0.14, 0.7, 0.04);                          // the handle beam, a prop leg
      g.fillStyle = ink(base); draw2.rect(g, -1.35, 0.62, 2.7, 0.8, 0.1);                                                                              // the box
      g.fillStyle = ink(acc); draw2.rect(g, -1.35, 0.62, 2.7, 0.2, 0.05); draw2.rect(g, -1.35, 1.24, 2.7, 0.18, 0.05);                                 // painted bands
      g.fillStyle = ink(INK.brickDeep, 'print'); for (let i = 0; i < 5; i++) draw2.rect(g, -1.1 + i * 0.5, 0.92, 0.28, 0.2, 0.03);                  // panel marks
      wheel(g, ink, -0.75, 0.55, 0.55); wheel(g, ink, 0.85, 0.55, 0.55);
      for (let k = 0; k < 14; k++) { g.fillStyle = ink(fruit[k % 3]!); draw2.ell(g, -1.15 + (k % 7) * 0.37 + (R() - 0.5) * 0.05, 1.5 + (k < 7 ? 0 : 0.2) + (k % 2) * 0.03, 0.17, 0.17); }   // heaped produce
      g.fillStyle = ink(INK.bark); draw2.rect(g, -0.07, 1.4, 0.14, 1.0, 0.04);                                                                          // umbrella pole
      g.fillStyle = ink(acc);
      g.beginPath(); g.moveTo(-1.5, 2.2); for (let i = 0; i <= 14; i++) { const a = Math.PI - (i / 14) * Math.PI; g.lineTo(Math.cos(a) * 1.5, 2.2 + Math.sin(a) * 0.62); } g.closePath(); g.fill();   // the umbrella
      g.fillStyle = ink(base);
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-1.5 + i * 1.0 + 0.5, 2.2); const a0 = Math.PI - ((i * 1.0 + 0.5) / 3.0) * Math.PI; g.lineTo(Math.cos(a0) * 1.5, 2.2 + Math.sin(a0) * 0.62); const a1 = Math.PI - ((i * 1.0 + 1.0) / 3.0) * Math.PI; g.lineTo(Math.cos(a1) * 1.5, 2.2 + Math.sin(a1) * 0.62); g.closePath(); g.fill(); }
    };
    const front = (g: G, ink: Ink) => {
      g.fillStyle = ink(INK.bark); draw2.rect(g, -0.07, 1.4, 0.14, 0.9, 0.04);
      g.fillStyle = ink(base); draw2.rect(g, -0.62, 0.62, 1.24, 0.8, 0.1);
      g.fillStyle = ink(acc); draw2.rect(g, -0.62, 0.62, 1.24, 0.2, 0.05);
      g.fillStyle = ink('#2E2520'); draw2.rect(g, -0.74, 0.08, 0.2, 1.0, 0.07); draw2.rect(g, 0.54, 0.08, 0.2, 1.0, 0.07);                              // the wheels edge-on
      for (let k = 0; k < 7; k++) { g.fillStyle = ink(fruit[k % 3]!); draw2.ell(g, -0.5 + k * 0.17, 1.52 + (k % 2) * 0.06, 0.12, 0.12); }
      g.fillStyle = ink(acc); draw2.ell(g, 0, 2.42, 0.42, 0.2);                                                                                          // only the crown of the umbrella: its canopy is on the side plane
    };
    const [ptsA, paintA] = drawnPiece(side, 4.1, 2.9, ctx.seed, 80);
    const [ptsB, paintB] = drawnPiece(front, 2.6, 2.9, ctx.seed + 7, 80);
    const g = root(crossCard(ptsA, {
      paint: paintA, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 100, contact: CONTACT, back: 'mirror',
      second: { pts: ptsB, paint: paintB },
    }));
    g.rotation.y = Math.PI / 2; // the cart's length runs along its local Z, as the shopfront it stands at expects
    return g;
  },
};

// ---- the parked motorbikes ---------------------------------------------------------------------------------------------

/** Body and trim of every parked bike: twelve pairs, each with an accent that contrasts with its body (never tone on tone). */
const BIKE_INKS: readonly (readonly [string, string])[] = [
  ['#B8402C', INK.marigold], [INK.flagBlue, INK.plaster], ['#E9DFC6', INK.flagRed], [INK.flagGreen, INK.marigoldLight],
  [INK.marigoldDeep, '#2E2520'], ['#3F6E7A', INK.marigold], ['#7B3F55', INK.plaster], ['#C9A227', '#2E2520'],
  ['#2F3B5C', INK.marigoldLight], ['#8C2F39', INK.plaster], ['#5E8C6A', '#2E2520'], ['#D9C07A', INK.flagBlue],
];

type BikeStyle = 'bike' | 'scooter' | 'delivery';

function bikeSide(g: G, ink: Ink, x: number, y: number, s: number, body: string, trim: string, style: BikeStyle = 'bike'): void {
  const rr = (cx: number, cy: number, w: number, h: number, k: number) => draw2.rect(g, x + cx * s, y + cy * s, w * s, h * s, k * s);
  const el = (cx: number, cy: number, rx: number, ry: number) => draw2.ell(g, x + cx * s, y + cy * s, rx * s, ry * s);
  if (style === 'scooter') {                                                                              // small wheels, a step-through floor, a front shield
    g.fillStyle = ink('#2E2520'); el(-0.6, 0.29, 0.29, 0.29); el(0.62, 0.29, 0.29, 0.29);                // tyres
    g.fillStyle = ink(INK.steel); el(-0.6, 0.29, 0.17, 0.17); el(0.62, 0.29, 0.17, 0.17);                // the wheel discs
    g.fillStyle = ink(INK.plaster); el(-0.6, 0.29, 0.06, 0.06); el(0.62, 0.29, 0.06, 0.06);              // hubs
    g.fillStyle = ink(body); rr(-1.0, 0.3, 0.66, 0.62, 0.22);                                             // the rear shell
    g.fillStyle = ink(trim); rr(-0.34, 0.3, 0.74, 0.16, 0.06);                                            // the floorboard
    g.fillStyle = ink(body); rr(0.38, 0.3, 0.34, 0.86, 0.14);                                             // the front shield
    g.fillStyle = ink('#2E2520'); rr(-0.98, 0.84, 0.66, 0.16, 0.07);                                      // the seat
    g.fillStyle = ink(INK.steelDark); rr(0.3, 1.08, 0.58, 0.13, 0.05);                                    // the handlebar
    g.fillStyle = ink(INK.marigoldLight); el(0.8, 0.94, 0.12, 0.12);                                      // the headlight
    return;
  }
  g.fillStyle = ink('#2E2520'); el(-0.66, 0.36, 0.36, 0.36); el(0.7, 0.36, 0.36, 0.36);                  // tyres
  g.fillStyle = ink(INK.steel); el(-0.66, 0.36, 0.23, 0.23); el(0.7, 0.36, 0.23, 0.23);                  // the wheel discs
  g.fillStyle = ink(INK.plaster); el(-0.66, 0.36, 0.08, 0.08); el(0.7, 0.36, 0.08, 0.08);                // hubs
  g.fillStyle = ink(INK.steelDark); rr(-0.42, 0.28, 0.9, 0.36, 0.1);                                     // the engine block
  g.fillStyle = ink(body); rr(-1.0, 0.56, 0.62, 0.2, 0.09); rr(0.46, 0.5, 0.5, 0.16, 0.08);             // the two mudguards
  g.fillStyle = ink(INK.steel); rr(-1.02, 0.2, 0.7, 0.13, 0.05);                                         // the exhaust
  g.fillStyle = ink(INK.steelDark); rr(0.56, 0.36, 0.13, 0.68, 0.04);                                    // the fork
  g.fillStyle = ink(body); rr(-0.3, 0.64, 0.86, 0.42, 0.17);                                             // the tank
  g.fillStyle = ink(trim); rr(-0.18, 0.84, 0.5, 0.1, 0.04);                                              // a stripe along it
  g.fillStyle = ink('#2E2520'); rr(-0.95, 0.74, 0.7, 0.19, 0.08);                                        // the seat
  g.fillStyle = ink(INK.steelDark); rr(0.42, 0.96, 0.55, 0.16, 0.05);                                    // the handlebar
  g.fillStyle = ink(INK.marigoldLight); el(0.88, 0.86, 0.13, 0.13);                                      // the headlight
  if (style === 'delivery') {                                                                             // a crate lashed behind the seat
    g.fillStyle = ink(trim); rr(-1.18, 0.92, 0.52, 0.46, 0.05);
    g.fillStyle = ink(INK.plaster, 'print'); rr(-1.12, 1.1, 0.4, 0.07, 0.02);
  }
}

/** How a cluster of parked bikes is laid out: ten compositions, each with its own count, spacing, headings, a flip (nose the other way) and styles. */
interface BikeSlot { x: number; z: number; yaw: number; flip?: boolean; scale?: number; style?: BikeStyle }
const BIKE_CLUSTERS: readonly (readonly BikeSlot[])[] = [
  [{ x: 0, z: 0, yaw: 0.2 }],
  [{ x: -0.1, z: -0.34, yaw: 0.04 }, { x: 0.2, z: 0.34, yaw: -0.05 }],
  [{ x: -0.5, z: -0.7, yaw: 0.1 }, { x: 0, z: 0, yaw: -0.06, style: 'delivery' }, { x: 0.45, z: 0.72, yaw: 0.14 }],
  [{ x: -0.35, z: -0.4, yaw: 0.05 }, { x: 0.3, z: 0.4, yaw: 0.05, flip: true }],
  [{ x: 0, z: 0, yaw: -0.12, style: 'scooter', scale: 0.92 }],
  [{ x: 0, z: -0.45, yaw: 0.36 }, { x: 0.15, z: 0.45, yaw: -0.34, style: 'scooter' }],
  [{ x: -0.6, z: -0.8, yaw: 0.08, scale: 0.95 }, { x: -0.05, z: 0, yaw: -0.05 }, { x: 0.5, z: 0.8, yaw: 0.1, flip: true, style: 'scooter' }],
  [{ x: 0, z: 0, yaw: 0.1, style: 'delivery', scale: 1.05 }],
  [{ x: -0.2, z: -0.4, yaw: -0.1, flip: true, style: 'scooter' }, { x: 0.2, z: 0.4, yaw: 0.12 }],
  [{ x: 0, z: 0, yaw: -0.18, flip: true, scale: 1.08 }],
];

const parkedBike: Builder = {
  billboard: 0.5,
  build(ctx: BuildCtx) {
    // each bike is its own card (a side view with a marigold headlight), set at its own angle to the kerb; the shader turns the
    // group toward the camera only when it is more than ~30 deg from face-on, so whichever way the camera looks none is a sliver.
    // Ten clusters differ in count, layout, nose direction, style and colour, and a variant's colours come from its index (not a
    // random draw), so neighbouring variants are never twins.
    const v = ctx.variant, slots = BIKE_CLUSTERS[v % BIKE_CLUSTERS.length]!;
    const g = new THREE.Group();
    slots.forEach((slot, k) => {
      const [body, trim] = BIKE_INKS[(v * 5 + k * 7) % BIKE_INKS.length]!;
      const [pts, paint] = drawnPiece((gg: G, ink: Ink) => bikeSide(gg, ink, 0, 0.02, 1, body, trim, slot.style), 2.4, 1.5, ctx.seed + k * 3, 100);
      const m = card(pts, paint, ctx, { pxPerUnit: 130, edgeWidth: EDGE * 0.8 });
      m.position.set(slot.x, 0, slot.z);
      m.rotation.y = slot.yaw + (slot.flip ? Math.PI : 0);
      if (slot.scale) m.scale.setScalar(slot.scale);
      g.add(m);
    });
    return g;
  },
};

// ---- the rubbish pile ----------------------------------------------------------------------------------------------------

const SACKS = ['#CFC5AE', '#5E7F9E', '#A8553A', '#C99A3A', '#6B7A58', '#8E8878'] as const;

const rubbishPile: Builder = {
  billboard: 0.6,
  build(ctx: BuildCtx) {
    const r = rngOf(ctx.seed), n = 7 + (ctx.variant % 3);
    const items = Array.from({ length: n }, (_, i) => ({ x: (i / (n - 1) - 0.5) * 1.5 + (r() - 0.5) * 0.15, y: 0.32 + Math.sin((i / (n - 1)) * Math.PI) * 0.3 * r() + (i % 2) * 0.1, rx: range(r, 0.24, 0.34), ry: range(r, 0.2, 0.3), c: SACKS[Math.floor(r() * SACKS.length)]!, tie: r() }));
    const draw = (g: G, ink: Ink) => {
      g.fillStyle = ink('#A8744A'); draw2.rect(g, -0.85, 0, 1.0, 0.22, 0.04); draw2.rect(g, -0.1, 0, 0.9, 0.18, 0.04);                       // flattened cardboard
      for (const it of items) { g.fillStyle = ink(it.c); draw2.ell(g, it.x, it.y, it.rx, it.ry); }
      for (const it of items) { g.fillStyle = ink('#2E2520', 'print'); g.beginPath(); g.moveTo(it.x - 0.05, it.y + it.ry * 0.85); g.lineTo(it.x + 0.05, it.y + it.ry * 0.85); g.lineTo(it.x + (it.tie - 0.5) * 0.14, it.y + it.ry * 1.25); g.closePath(); g.fill(); }
      g.fillStyle = ink(INK.marigold); draw2.ell(g, 0.5, 0.58, 0.1, 0.08);                                                                  // a marigold left in it
    };
    const [pts, paint] = drawnPiece(draw, 2.8, 1.5, ctx.seed, 100);
    return root(fanCard(pts, { paint, paper: ctx.paper, thickness: THICK, edgeWidth: EDGE, seed: ctx.seed, pxPerUnit: 140, contact: CONTACT, back: 'mirror', rear: { scale: 1.12, shift: 0.15, dz: -0.3, tone: 0.88 } }));
  },
};

// ---- the puddle, a decal on the page -------------------------------------------------------------------------------------

function puddleOutline(r: () => number): Pt[] {
  const n = 30, ph = r() * 6, w = range(r, 0.62, 0.72), h = range(r, 0.4, 0.52);
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = 1 + 0.18 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 5 + ph * 2); return [Math.cos(a) * w * k, Math.sin(a) * h * k] as Pt; });
}

const puddle: Builder = {
  rises: false, castShadow: false,
  build(ctx: BuildCtx) {
    const r = rngOf(ctx.seed), pts = puddleOutline(r);
    const paint: Paint = (P) => {
      P.gradient('#8A8F70', '#6E7458', 0.6); P.felt(0.5);
      P.layer(pts.map(([x, y]) => [x * 0.72, y * 0.7 + 0.02] as Pt), '#A2A787', { lip: 0.5, depth: DEPTH * 0.6 });
      P.layer((g) => { for (let i = 0; i < 4; i++) g.fillRect(-0.4 + r() * 0.5, -0.2 + i * 0.1, 0.25 + r() * 0.2, 0.025); }, '#E4DCC4', { depth: DEPTH * 0.4, shadow: 0.2 });   // a few pale sheen marks, printed like the page's own
    };
    const c = card(pts, paint, ctx, { ...mounted, thickness: 0.012, edgeWidth: EDGE * 0.5, pxPerUnit: 120, back: false });
    const g = new THREE.Group(); g.rotation.x = -Math.PI / 2; g.position.y = 0.03; g.add(c);
    return root(g);
  },
};

export const SCENE_BUILDERS: Record<string, Builder> = {
  shrine, prayer_flags: prayerFlags, vendor_cart: vendorCart, parked_bike: parkedBike, rubbish_pile: rubbishPile, puddle,
};

void range;
