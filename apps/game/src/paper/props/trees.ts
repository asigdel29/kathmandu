/**
 * The valley's three street trees as slotted crosses (two printed planes at 90 deg), five seeded variants each (outline,
 * size +-15 %, print): the peepal (a wide crown of heart-shaped leaves on a whitewashed stone seat, moss green with a few
 * marigold leaves), the bottlebrush (narrow and weeping, red brushes), the jacaranda (a flat umbrella with lilac-blue
 * blossom clusters).
 */
import * as THREE from 'three';
import { crossCard } from '../lib/paperkit-3d.js';
import { draw2, fillLeaf, fillLimb, fromDrawing, roughen, shape } from '../lib/paperkit-2d.js';
import { card, DEPTH, ellipse, fillBloom, fillHeart, footed, INK, range, rngOf, sizeJitter, tone, type BuildCtx, type Paint, type Pt, type Print } from './ink.ts';

/** How many seeded variants of each tree there are. */
export const TREE_VARIANT_COUNT = 5;

const PX = 84;

// ---- outlines (pure: tested without a canvas) --------------------------------------------------------------------

/** The peepal: a wide lobed crown on a short fat trunk that stands on a whitewashed stone seat (chautara). */
export function peepalOutline(seed: number): { pts: Pt[]; w: number; h: number } {
  const r = rngOf(seed), k = sizeJitter(r);
  const w = 6.2 * k, h = 6.5 * k * range(r, 0.94, 1.06), trunk = range(r, 0.62, 0.8), seat = range(r, 1.1, 1.35);
  const ry = h * 0.36, cy = h - ry;
  const crown = shape.radial(r, { cx: 0, cy, rx: w / 2, ry, lobes: 7 + Math.floor(r() * 3), depth: range(r, 0.15, 0.22), wobble: 0.04, stalk: { w: trunk, base: 0 } }) as Pt[];
  const arc = crown.slice(0, crown.length - 4);
  const yJ = crown[crown.length - 3]![1];
  const half = trunk / 2;
  const foot: Pt[] = [[-half, yJ], [-half * 1.1, 0.9], [-seat, 0.72], [-seat, 0], [seat, 0], [seat, 0.72], [half * 1.1, 0.9], [half, yJ]];
  return { pts: footed([...arc, ...foot], 0.03), w, h };
}

/** The bottlebrush: a narrow weeping crown, drooping lobes hanging off a crooked trunk. */
export function bottlebrushOutline(seed: number): { pts: Pt[]; w: number; h: number } {
  const r = rngOf(seed), k = sizeJitter(r);
  const w = 3.5 * k, h = 6 * k;
  const lean = range(r, -0.18, 0.18) * w;
  const drops = 5 + Math.floor(r() * 2);
  const pts = fromDrawing((g) => {
    g.fillStyle = '#000';
    fillLimb(g, 0, 0, lean * 0.4, h * 0.25, lean, h * 0.52, 0.55 * k, 0.36 * k);
    draw2.ell(g, lean, h * 0.69, w * 0.43, h * 0.17);                      // the crown mass
    for (let i = 0; i < drops; i++) {                                    // the hanging fronds
      const u = (i + 0.5) / drops - 0.5, x = lean + u * w * 0.92, len = h * range(r, 0.17, 0.27) * (1 - Math.abs(u) * 0.5);
      draw2.ell(g, x, h * 0.58 - len * 0.45, w * 0.1 * range(r, 0.95, 1.2), len);
    }
  }, { w: w + 1.2, h: h + 0.2, res: 60, simplify: 1, name: 'bottlebrush' });
  return { pts: footed(pts, 0.04), w, h };
}

/** The jacaranda: a broad flat-topped umbrella of lobes on a slim trunk. */
export function jacarandaOutline(seed: number): { pts: Pt[]; w: number; h: number } {
  const r = rngOf(seed), k = sizeJitter(r);
  const w = 7 * k, h = 7.2 * k, trunk = range(r, 0.5, 0.62);
  const ry = h * 0.27, cy = h - ry;
  const pts = shape.radial(r, { cx: 0, cy, rx: w / 2, ry, lobes: 9 + Math.floor(r() * 3), depth: range(r, 0.14, 0.2), wobble: 0.04, stalk: { w: trunk, base: 0 } }) as Pt[];
  return { pts: footed(pts, 0.03), w, h };
}

// ---- prints -------------------------------------------------------------------------------------------------------

/** Leaf positions spread over an ellipse, kept apart by `gap`, the first few pushed to the rim (the tips). */
function spread(r: () => number, n: number, cx: number, cy: number, rx: number, ry: number, gap: number, hole?: (x: number, y: number) => boolean): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let guard = 0; out.length < n && guard < 4000; guard++) {
    const rim = out.length < n * 0.4 ? 0.62 : 0, a = r() * Math.PI * 2, d = Math.sqrt(rim + (1 - rim) * r()) * 0.88;
    const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
    if (hole?.(x, y)) continue;
    if (out.some((q) => Math.hypot(q.x - x, q.y - y) < gap)) continue;
    out.push({ x, y });
  }
  return out;
}

function paintPeepal(seed: number, w: number, h: number): Paint {
  return (P: Print) => {
    const r = rngOf(seed + 5), ry = h * 0.36, cy = h - ry, rx = w / 2;
    P.gradient(tone(INK.moss, 0.06), tone(INK.moss, -0.07), 0.5);
    P.felt(0.8);
    // an inner, paler canopy sheet: a smaller lobed crown laid on the base
    const inner = shape.radial(r, { cx: 0, cy: cy + ry * 0.05, rx: rx * 0.78, ry: ry * 0.74, lobes: 8, depth: 0.18, wobble: 0.04 }) as Pt[];
    P.layer(inner, INK.leafMid, { rim: 0.8, depth: DEPTH });
    // trunk and limbs: one cut layer, a fat trunk splitting low into six tapered limbs
    const sy = cy - ry * 0.42, T = 0.7;
    P.layer((g) => {
      fillLimb(g, 0, 0.6, 0, sy * 0.6, 0, sy, T, T * 0.55);
      for (let i = 0; i < 6; i++) {
        const t = i / 5 - 0.5, a = t * 2.3 + (r() - 0.5) * 0.25, len = range(r, 0.62, 0.78);
        const ex = Math.sin(a) * rx * len, ey = sy + Math.cos(a) * (cy + ry * 0.55 - sy) * len;
        fillLimb(g, 0, sy, ex * 0.3, sy + (ey - sy) * 0.7, ex, ey, T * 0.42, T * 0.12);
      }
    }, INK.bark, { lip: 0.8, depth: DEPTH });
    // heart leaves, ~1/7 of the crown across: 22, most pale moss, a few deep, three in marigold
    const L = w * 0.15, spots = spread(r, 22, 0, cy, rx * 0.95, ry * 0.9, L * 0.72, (x, y) => Math.abs(x) < T * 0.7 && y < sy + ry * 0.2);
    const tones = spots.map((_, i) => (i % 7 === 3 ? INK.marigold : i % 7 === 6 ? tone(INK.leafDark, -0.02) : i % 4 === 1 ? tone(INK.leafLight, 0.04) : INK.leafLight));
    P.layer((g) => {
      spots.forEach((s, i) => { g.fillStyle = tones[i]!; fillHeart(g, s.x, s.y, L * range(r, 0.9, 1.15), Math.atan2(s.y - sy, s.x) + (r() - 0.5) * 1.1); });
    }, INK.leafLight, { lip: 0.7, depth: DEPTH });
    P.draw((g) => { // faint midribs, printed
      g.lineWidth = L * 0.03; g.lineCap = 'round'; g.strokeStyle = 'rgba(46,37,32,0.32)';
      spots.forEach((s) => { const a = Math.atan2(s.y - sy, s.x); g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x + Math.cos(a) * L * 0.8, s.y + Math.sin(a) * L * 0.8); g.stroke(); });
    });
    // the whitewashed seat at the foot: a cream band with a deep brick coping and marigold petals left on it
    P.layer([[-1.4, 0], [1.4, 0], [1.4, 0.74], [-1.4, 0.74]], INK.plaster, { rim: 0.7, depth: DEPTH });
    P.layer([[-1.45, 0.58], [1.45, 0.58], [1.45, 0.76], [-1.45, 0.76]], INK.brickDeep, { depth: DEPTH * 0.7 });
    P.layer((g) => { for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-0.9 + i * 0.45 + (r() - 0.5) * 0.12, 0.3 + (r() - 0.5) * 0.1, 0.075, 0, Math.PI * 2); g.fill(); } }, INK.marigold, { depth: DEPTH * 0.6 });
    P.innerShade(tone(INK.moss, -0.55), { alpha: 0.3, blurPx: 12 });
  };
}

function paintBottlebrush(seed: number, w: number, h: number): Paint {
  return (P: Print) => {
    const r = rngOf(seed + 9);
    P.gradient(tone('#59744A', 0.05), tone('#3F5A38', -0.04), 0.4);
    P.felt(0.8);
    const sx = 0, top = h * 0.52;
    P.layer((g) => { // the trunk and three limbs
      fillLimb(g, 0, 0.3, 0.1, h * 0.25, 0, top, 0.5, 0.3);
      for (let i = 0; i < 3; i++) { const a = (i - 1) * 0.8; fillLimb(g, 0, top - 0.2, Math.sin(a) * w * 0.15, top + 0.5, Math.sin(a) * w * 0.34, top + 1.1 + (1 - Math.abs(a)) * 0.3, 0.28, 0.1); }
    }, INK.bark, { lip: 0.8, depth: DEPTH });
    // weeping leaf blades hanging in two tones
    const n = 26;
    P.layer((g) => {
      for (let i = 0; i < n; i++) {
        const x = (r() - 0.5) * w * 0.85, y = top + 0.6 + r() * h * 0.2 - (Math.abs(x) / w) * 0.7;
        g.fillStyle = i % 3 === 0 ? INK.leafDark : INK.leafMid;
        fillLeaf(g, x, y, range(r, 1.1, 1.7), -Math.PI / 2 + (r() - 0.5) * 0.4, 0.15);
      }
    }, INK.leafMid, { lip: 0.6, depth: DEPTH });
    // the brushes: fat red capsules with a marigold tip (the accent that contrasts with the green)
    const brushes = Array.from({ length: 13 }, () => ({ x: (r() - 0.5) * w * 0.8, y: top + 0.3 + r() * h * 0.22, a: -Math.PI / 2 + (r() - 0.5) * 1.5 }));
    P.layer((g) => {
      for (const b of brushes) { g.save(); g.translate(b.x, b.y); g.rotate(b.a + Math.PI / 2); g.beginPath(); g.ellipse(0, 0, 0.17, 0.46, 0, 0, Math.PI * 2); g.restore(); g.fillStyle = b.y > top + 1.2 ? INK.flagRed : INK.brickDeep; g.fill(); }
    }, INK.flagRed, { lip: 0.8, depth: DEPTH });
    P.layer((g) => { for (const b of brushes) { g.beginPath(); g.arc(b.x - Math.sin(b.a + Math.PI / 2) * -0.0, b.y + Math.cos(b.a + Math.PI / 2) * 0.3, 0.085, 0, Math.PI * 2); g.fill(); } }, INK.marigoldLight, { depth: DEPTH * 0.6 });
    P.innerShade('#2a3a22', { alpha: 0.3, blurPx: 10 });
    void sx;
  };
}

function paintJacaranda(seed: number, w: number, h: number): Paint {
  return (P: Print) => {
    const r = rngOf(seed + 13), ry = h * 0.27, cy = h - ry, rx = w / 2;
    P.gradient(tone(INK.moss, 0.04), tone(INK.moss, -0.08), 0.5);
    P.felt(0.8);
    const sy = cy - ry * 0.5;
    P.layer((g) => {
      fillLimb(g, 0, 0.3, 0.1, sy * 0.5, 0, sy, 0.55, 0.32);
      for (let i = 0; i < 5; i++) { const t = i / 4 - 0.5, ex = t * rx * 1.5, ey = cy + ry * (0.25 - Math.abs(t) * 0.3); fillLimb(g, 0, sy, ex * 0.3, sy + (ey - sy) * 0.8, ex, ey, 0.3, 0.1); }
    }, INK.bark, { lip: 0.8, depth: DEPTH });
    // fern sprigs: a limb with leaflets either side, in two greens
    P.layer((g) => {
      for (let i = 0; i < 11; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.85, x = Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d, dir = Math.atan2(y - sy, x) + (r() - 0.5);
        g.fillStyle = i % 2 ? INK.leafLight : INK.leafDark;
        for (let k = 0; k < 5; k++) { const bx = x + Math.cos(dir) * k * 0.28, by = y + Math.sin(dir) * k * 0.28; fillLeaf(g, bx, by, 0.5, dir + 1.2, 0.3); fillLeaf(g, bx, by, 0.5, dir - 1.2, 0.3); }
      }
    }, INK.leafMid, { lip: 0.6, depth: DEPTH });
    // the blossom: sixteen clusters of five blooms, lilac over lilac-blue, cream hearts (the crown's accent)
    const R = w * 0.075, spots = spread(r, 16, 0, cy + ry * 0.05, rx * 0.95, ry * 0.88, R * 1.6, (x, y) => Math.abs(x) < 0.4 && y < sy + 0.4);
    P.layer((g) => { spots.forEach((s, i) => { g.fillStyle = i % 3 === 0 ? INK.lilacDeep : INK.lilac; fillBloom(g, s.x, s.y, R * range(r, 0.9, 1.2), 5, r() * 6); }); }, INK.lilac, { lip: 0.8, depth: DEPTH });
    P.layer((g) => { spots.forEach((s, i) => { g.fillStyle = i % 2 ? INK.lilacLight : INK.flagWhite; g.beginPath(); g.arc(s.x + R * 0.1, s.y, R * 0.4, 0, Math.PI * 2); g.fill(); }); }, INK.lilacLight, { lip: 0.6, depth: DEPTH * 0.7 });
    P.innerShade(tone(INK.moss, -0.55), { alpha: 0.28, blurPx: 12 });
  };
}

// ---- the crossed pieces -------------------------------------------------------------------------------------------

function cross(outline: { pts: Pt[]; w: number; h: number }, paintOf: (seed: number, w: number, h: number) => Paint, ctx: BuildCtx, second: { pts: Pt[]; w: number; h: number }): THREE.Group {
  const g = crossCard(outline.pts, {
    paint: paintOf(ctx.seed, outline.w, outline.h), paper: ctx.paper, thickness: 0.08 * (1.7 / 3.6), edgeWidth: 0.08 * (1.7 / 3.6), seed: ctx.seed, pxPerUnit: PX,
    contact: { amount: 0.14, height: 0.7, color: '#6b4524' }, rimLight: [-0.55, 0.83],
    second: { pts: second.pts, paint: paintOf(ctx.seed + 31, second.w, second.h) },
  });
  const root = new THREE.Group(); root.add(g);
  root.rotation.y = (ctx.variant % 2 ? -1 : 1) * 0.4; // turned off the camera axis: the second plane is never edge-on to a front view
  return root;
}

export function buildPeepal(ctx: BuildCtx): THREE.Group { return cross(peepalOutline(ctx.seed), paintPeepal, ctx, peepalOutline(ctx.seed + 31)); }
export function buildBottlebrush(ctx: BuildCtx): THREE.Group { return cross(bottlebrushOutline(ctx.seed), paintBottlebrush, ctx, bottlebrushOutline(ctx.seed + 31)); }
export function buildJacaranda(ctx: BuildCtx): THREE.Group { return cross(jacarandaOutline(ctx.seed), paintJacaranda, ctx, jacarandaOutline(ctx.seed + 31)); }

void card; void roughen; void ellipse;
