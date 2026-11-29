/**
 * The printed facades and roofs of the valley's buildings: one layered paper collage per style x variant.
 *
 * A facade print is a cell of 8 x 8 m that tiles along the wall (u) and is read in four horizontal bands (v, metres
 * up from the cell's foot): the ground floor (shop band, never repeated), one storey (repeated for every upper
 * floor), the parapet or eave band under the roof, and a plain gable strip for the wall above the eaves. Every print
 * is laid back to front like cut card: a base sheet (brick courses or plaster), the structure (floor beams, plinth,
 * coping), bold motifs that contrast with the base (the carved timber window with its lattice, shutters, a blank
 * signboard), and an ornament (a marigold garland, a tika smear by the door). Every layer drops a short warm shadow
 * and shows a pale lip on its lit edges (`P.layer`). Nothing is cut along the cell's sides or its foot: those are
 * folds, not cuts.
 *
 * Each print also returns a window mask: one grey level per pane (an id), so the night shader can light 30-50 % of the
 * panes per building without a second print.
 */
import { mix, printCard, shade } from '../lib/paperkit-2d.js';
import { PALETTE } from '../palette.ts';

/** Metres covered by one cell, both ways. */
export const CELL_M = 8;
/** Print pixels per metre (about the hero's size on screen at the diorama distance). */
export const PX_PER_M = 36;
export const CELL_PX = CELL_M * PX_PER_M;
/** Band edges inside the cell, metres from its foot. */
export const BANDS = { ground: [0, 3.1], storey: [3.1, 6.2], top: [6.2, 6.8], gable: [6.8, 8.0] } as const;
export const STOREY_M = 3.1;
export const PARAPET_M = 0.6;
export const VARIANTS = 5;

export type FacadeStyle = 'newari_brick' | 'rcc_plaster_white' | 'rcc_plaster_pastel' | 'rcc_unfinished' | 'commercial_glass' | 'tin_shed' | 'temple_brick' | 'institutional' | 'tile_roof';
export const FACADE_STYLES: readonly FacadeStyle[] = ['newari_brick', 'rcc_plaster_white', 'rcc_plaster_pastel', 'rcc_unfinished', 'commercial_glass', 'tin_shed', 'temple_brick', 'institutional', 'tile_roof'];
export type RoofKind = 'flat' | 'tin' | 'tile';
export const ROOF_KINDS: readonly RoofKind[] = ['flat', 'tin', 'tile'];

type Ctx = CanvasRenderingContext2D;
interface PrintResult { canvas: HTMLCanvasElement | OffscreenCanvas; mask: HTMLCanvasElement | OffscreenCanvas | null; ms: number }

interface Spec {
  /** Wall material: brick courses in two tones, or a plaster sheet. */
  wall: 'brick' | 'plaster' | 'corrugated' | 'glass';
  base: string; alt: string;
  /** Floor beams and the eave board. */
  beam: string;
  window: 'newari' | 'framed' | 'ribbon' | 'vent' | 'arch' | 'temple';
  bays: number;
  frame: string; pane: string;
  shutters: string[];
  signs: string[];
  shop: 'shutter' | 'door' | 'glass' | 'arcade' | 'timber';
  /** Chance of a marigold garland over the ground floor, and of a tika smear by the door. */
  garland: number;
  gilt: boolean;
}

const M = PALETTE;
const SPECS: Record<FacadeStyle, Spec> = {
  newari_brick: { wall: 'brick', base: M.brick, alt: M.brickDeep, beam: M.timber, window: 'newari', bays: 2, frame: M.timber, pane: M.ink, shutters: [M.timber, M.marigold, M.flagBlue], signs: [M.marigold, M.flagBlue, '#E8DCC0'], shop: 'timber', garland: 0.45, gilt: false },
  rcc_plaster_white: { wall: 'plaster', base: M.plaster, alt: '#E2D4B6', beam: '#C9BDA3', window: 'framed', bays: 2, frame: '#6B5A4C', pane: M.ink, shutters: [M.flagBlue, M.marigold, M.timber], signs: [M.flagBlue, M.marigold, '#B0533A'], shop: 'shutter', garland: 0.2, gilt: false },
  rcc_plaster_pastel: { wall: 'plaster', base: '#E6CBA8', alt: '#D9B994', beam: '#C0A27F', window: 'framed', bays: 2, frame: '#6B5A4C', pane: M.ink, shutters: [M.flagBlue, M.timber, M.marigold], signs: [M.flagBlue, M.marigold, '#E8DCC0'], shop: 'shutter', garland: 0.2, gilt: false },
  rcc_unfinished: { wall: 'brick', base: '#C9C2B4', alt: '#B7AF9F', beam: '#9D9585', window: 'vent', bays: 2, frame: '#6F675A', pane: M.ink, shutters: [M.timber, M.flagBlue], signs: [M.marigold, M.flagBlue], shop: 'shutter', garland: 0.1, gilt: false },
  commercial_glass: { wall: 'glass', base: '#9AA9AE', alt: '#8296A0', beam: '#D9D0BC', window: 'ribbon', bays: 4, frame: '#E8DCC0', pane: '#6E8693', shutters: [M.flagBlue], signs: [M.flagBlue, M.marigold], shop: 'glass', garland: 0, gilt: false },
  tin_shed: { wall: 'corrugated', base: '#7A93A6', alt: '#5F7A8E', beam: '#58493C', window: 'vent', bays: 4, frame: '#58493C', pane: M.ink, shutters: [M.marigold, M.timber], signs: [M.marigold], shop: 'door', garland: 0, gilt: false },
  temple_brick: { wall: 'brick', base: M.brickDeep, alt: '#6F3022', beam: M.timber, window: 'temple', bays: 2, frame: M.timber, pane: M.ink, shutters: [M.timber, M.marigold], signs: [M.gilt], shop: 'timber', garland: 0.8, gilt: true },
  institutional: { wall: 'plaster', base: '#E8DCC0', alt: '#D9CAA8', beam: '#B9A98A', window: 'arch', bays: 2, frame: '#7A5A44', pane: M.ink, shutters: [M.flagBlue], signs: [M.flagBlue], shop: 'arcade', garland: 0, gilt: false },
  tile_roof: { wall: 'plaster', base: '#E9DCC0', alt: '#D8C8A6', beam: M.timber, window: 'framed', bays: 2, frame: M.timber, pane: M.ink, shutters: [M.timber, M.flagBlue], signs: [M.marigold], shop: 'door', garland: 0.3, gilt: false },
};

/** An arched opening: straight sides, a semicircular head. */
function arch(g: Ctx, x: number, y: number, w: number, h: number): void {
  const r = w / 2;
  g.moveTo(x, y); g.lineTo(x, y + h - r); g.arc(x + r, y + h - r, r, Math.PI, 0, false); g.lineTo(x + w, y); g.closePath();
}

function rr(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
}

type Paint = (P: any) => void;
type Mask = (g: Ctx, id: () => string) => void;

/** A seeded random stream whose state can be saved and restored (a layer and its shadow must draw the same marks). */
interface Seeded { (): number; get(): number; set(v: number): void }
function seeded(seed: number): Seeded {
  let a = (seed >>> 0) || 0x9e3779b9;
  const f = (() => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }) as Seeded;
  f.get = () => a; f.set = (v) => { a = v; };
  return f;
}
let R: Seeded = seeded(1);

/** A context whose colour is fixed (fills draw in whatever colour the caller set), so a layer's shapes can be cast as a shadow. */
function flat(g: Ctx): Ctx {
  return new Proxy(g, {
    get(t, k) { const v = (t as any)[k]; return typeof v === 'function' ? v.bind(t) : v; },
    set(t, k, v) { if (k === 'fillStyle' || k === 'strokeStyle') return true; (t as any)[k] = v; return true; },
  });
}

/**
 * One cut-paper layer: a short warm shadow, then the layer with a pale lip on its lit edges (the kit's `P.layer`
 * without its blurred shadow, which costs ten times the rest: here the shadow is a crisp offset copy at ~1-2 px).
 * `depth` is the layer's thickness in the kit's units (0.2-0.55 for facade parts).
 */
function lay(P: any, fn: (g: Ctx) => void, color: string, o: { depth?: number; shadow?: number; lip?: number; shade?: number; alpha?: number; rim?: number } = {}): void {
  const depth = o.depth ?? 0.4, shadow = o.shadow ?? 1, alpha = o.alpha ?? 1;
  if (shadow > 0) {
    const d = 0.11 * depth * Math.min(1.2, shadow), state = R.get();
    P.draw((g: Ctx) => {
      g.fillStyle = '#3a1e0a'; g.globalAlpha = Math.min(0.5, 0.36 * shadow) * alpha; g.translate(0.55 * d, -0.83 * d);
      fn(flat(g));
    });
    R.set(state); // the layer draws the same marks the shadow did
  }
  P.layer(fn, color, { shadow: 0, lip: o.lip ?? 1, shade: 0, rim: o.rim ?? 0, depth, alpha });
}

/** One pane id per window: a distinct grey (1..250), 0 stays "not a pane". */
function idMaker(r: () => number): () => string {
  return () => { const v = 20 + Math.floor(r() * 230); return `rgb(${v},${v},${v})`; };
}

/** The base sheet of the whole cell: brick courses, plaster with flecks, corrugated tin, or curtain glass. */
function paintBase(P: any, s: Spec, r: () => number, tone: number): void {
  const base = shade(s.base, tone), alt = shade(s.alt, tone);
  P.fill(mix(base, alt, 0.12));
  P.gradient(rgba0(shade(base, 0.05)), rgba0(shade(alt, -0.04)), 0);
  if (s.wall === 'brick') {
    const hB = 0.22, wB = CELL_M / 17; // 17 bricks across: the courses meet themselves where the cell repeats
    const tones = [base, alt, mix(base, alt, 0.5)];
    // pale mortar underneath, then every brick cut from card: one layer, three tones, each brick with its lip and shadow
    P.fill(mix(base, '#EFE3C9', s.base === M.brick || s.base === M.brickDeep ? 0.55 : 0.4));
    const rowsN = Math.ceil(CELL_M / hB), colsN = Math.ceil(CELL_M / wB) + 1;
    const pick = Array.from({ length: rowsN * colsN }, () => Math.floor(r() * 3));
    lay(P, (g: Ctx) => {
      for (let row = 0, y = 0.02; y < CELL_M; y += hB, row++) {
        const off = (row % 2) * wB * 0.5;
        for (let c = 0, x = -wB + off; x < CELL_M; x += wB, c++) {
          g.fillStyle = tones[pick[row * colsN + (c % 17)]!]!;
          g.beginPath(); rr(g, x + 0.025, y, wB - 0.05, hB - 0.04, 0.03); g.fill();
        }
      }
    }, tones[0]!, { depth: 0.22, shadow: 0.7, lip: 0.8, shade: 0 });
  } else if (s.wall === 'plaster') {
    // a hand-floated sheet: two soft patches and rounded flecks in two tones
    lay(P, (g: Ctx) => {
      g.fillStyle = alt;
      for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(r() * CELL_M, r() * CELL_M, 0.7 + r() * 1.2, 0.4 + r() * 0.7, r() * 3, 0, 7); g.fill(); }
    }, alt, { depth: 0.12, shadow: 0, lip: 0, shade: 0, alpha: 0.35 });
    P.marks('dab', { color: shade(s.alt, -0.12), alpha: 0.35, size: 0.12, units: true, density: 0.6 });
  } else if (s.wall === 'corrugated') {
    // vertical ribs: alternating pale and dark strips, each a cut strip of tin
    lay(P, (g: Ctx) => {
      for (let x = 0; x < CELL_M; x += 0.32) { g.fillStyle = shade(s.base, 0.1); g.fillRect(x, 0, 0.14, CELL_M); g.fillStyle = shade(s.alt, -0.03); g.fillRect(x + 0.14, 0, 0.18, CELL_M); }
    }, alt, { depth: 0.2, shadow: 0.5, lip: 0.6, shade: 0 });
    // rust bloom and a few patched sheets
    lay(P, (g: Ctx) => {
      g.fillStyle = '#8F6B4E';
      for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(r() * CELL_M, r() * 3.3, 0.5 + r() * 0.7, 0.25 + r() * 0.35, 0.3, 0, 7); g.fill(); }
    }, '#8F6B4E', { depth: 0.2, alpha: 0.55, lip: 0.4 });
  } else {
    // curtain glass: broad panes in two cool tones with cream mullions added by the windows
    lay(P, (g: Ctx) => {
      for (let y = 0; y < CELL_M; y += 1.55) for (let x = 0; x < CELL_M; x += 2) { g.fillStyle = r() < 0.5 ? base : alt; g.fillRect(x + 0.05, y + 0.05, 1.9, 1.45); }
    }, base, { depth: 0.2, shadow: 0.6, lip: 0.8, shade: 0 });
  }
}

/** A canvas colour from hex (the kit's gradient takes colour strings). */
function rgba0(c: string): string { return c; }

/** The floor beam under every storey, the plinth and the eave board with its coping. */
function paintStructure(P: any, s: Spec, tone: number): void {
  const beam = shade(s.beam, tone);
  const dark = shade(s.beam, -0.25);
  lay(P, (g: Ctx) => {
    g.fillStyle = beam;
    g.fillRect(0, BANDS.storey[0], CELL_M, 0.3);               // the beam on top of the ground floor
    g.fillRect(0, BANDS.top[0], CELL_M, 0.2);                  // the eave board
    g.fillStyle = shade(s.beam, 0.12);
    g.fillRect(0, BANDS.top[0] + 0.2, CELL_M, 0.18);           // the coping card on the parapet
    g.fillStyle = dark;
    g.fillRect(0, 0, CELL_M, 0.34);                            // the plinth
  }, beam, { depth: 0.45, shadow: 1, lip: 1, shade: 0 });
  // a thin darker line where the coping meets the board, and under the beam
  lay(P, (g: Ctx) => {
    g.fillStyle = shade(s.beam, -0.45);
    g.fillRect(0, BANDS.storey[0] - 0.05, CELL_M, 0.06);
    g.fillRect(0, BANDS.top[0] - 0.05, CELL_M, 0.06);
  }, dark, { depth: 0.1, shadow: 0, lip: 0, shade: 0, alpha: 0.8 });
}

/** One upper-floor window of the style, centred at x, with its glass ids in the mask. */
function windows(P: any, s: Spec, r: () => number, v: number, mask: Mask[]): void {
  const y0 = BANDS.storey[0];
  const bay = CELL_M / s.bays;
  const xs = Array.from({ length: s.bays }, (_, i) => bay * (i + 0.5) + (r() - 0.5) * 0.12);
  const frame = s.window === 'newari' || s.window === 'temple' ? mix(shade(s.frame, (v - 2) * 0.02), '#9A6A44', 0.3) : shade(s.frame, (v - 2) * 0.02);
  const accent = s.shutters[(v + 1) % s.shutters.length]!;
  if (s.window === 'newari' || s.window === 'temple') {
    const W = 2.3, H = 2.05, sill = y0 + 0.42;
    // 1) the projecting timber frame with its carved lintel and sill
    lay(P, (g: Ctx) => {
      g.fillStyle = frame;
      for (const x of xs) {
        g.beginPath(); rr(g, x - W / 2 - 0.15, sill - 0.14, W + 0.3, 0.2, 0.05); g.fill();           // the sill
        g.beginPath(); rr(g, x - W / 2, sill, W, H, 0.08); g.fill();                                     // the frame
        g.beginPath(); rr(g, x - W / 2 - 0.12, sill + H, W + 0.24, 0.3, 0.1); g.fill();                  // the lintel
      }
    }, frame, { depth: 0.55, shadow: 1.1, lip: 1, shade: 0 });
    // 2) the lattice field: dark panes in a countable 3 x 4 grid, each pane its own paper cut-out (the big motif)
    const cols = 3, rows = 4, pw = (W - 0.3 - 0.12 * (cols - 1)) / cols, ph = (H - 0.3 - 0.1 * (rows - 1)) / rows;
    lay(P, (g: Ctx) => {
      g.fillStyle = s.pane;
      for (const x of xs) for (let c = 0; c < cols; c++) for (let rw = 0; rw < rows; rw++) {
        g.beginPath(); rr(g, x - W / 2 + 0.15 + c * (pw + 0.12), sill + 0.15 + rw * (ph + 0.1), pw, ph, 0.04); g.fill();
      }
    }, s.pane, { depth: 0.3, shadow: 0.7, lip: 0.7, shade: 0 });
    // 3) the carved band: three notches on the lintel and the diamond cut-outs, in the contrasting accent or gilt
    lay(P, (g: Ctx) => {
      g.fillStyle = s.gilt ? M.gilt : accent;
      for (const x of xs) {
        for (let k = -1; k <= 1; k++) { g.beginPath(); g.arc(x + k * 0.55, sill + H + 0.15, 0.085, 0, 7); g.fill(); }
        g.beginPath(); g.moveTo(x, sill + H * 0.5 + 0.28); g.lineTo(x + 0.14, sill + H * 0.5); g.lineTo(x, sill + H * 0.5 - 0.28); g.lineTo(x - 0.14, sill + H * 0.5); g.closePath(); g.fill();
      }
    }, accent, { depth: 0.25, shadow: 0.5, lip: 0.8, shade: 0 });
    // lit mask: one id per window (the whole lattice lights together, a lamp behind the carved screen)
    mask.push((g, id) => { for (const x of xs) { g.fillStyle = id(); for (let c = 0; c < cols; c++) for (let rw = 0; rw < rows; rw++) { g.beginPath(); rr(g, x - W / 2 + 0.15 + c * (pw + 0.12), sill + 0.15 + rw * (ph + 0.1), pw, ph, 0.04); g.fill(); } } });
    return;
  }
  if (s.window === 'ribbon') {
    // a band of tall glass panes with cream mullions
    const H = 1.55, sill = y0 + 0.75, n = 8, pw = CELL_M / n;
    lay(P, (g: Ctx) => {
      g.fillStyle = s.pane;
      for (let i = 0; i < n; i++) { g.beginPath(); rr(g, i * pw + 0.08, sill, pw - 0.16, H, 0.04); g.fill(); }
    }, s.pane, { depth: 0.3, shadow: 0.7, lip: 0.8, shade: 0 });
    lay(P, (g: Ctx) => { g.fillStyle = shade(s.pane, 0.22); for (let i = 0; i < n; i++) g.fillRect(i * pw + 0.16, sill + H * 0.55, pw - 0.32, 0.12); }, s.pane, { depth: 0.15, shadow: 0, lip: 0.7, shade: 0, alpha: 0.7 });
    mask.push((g, id) => { for (let i = 0; i < n; i++) { g.fillStyle = id(); g.beginPath(); rr(g, i * pw + 0.08, sill, pw - 0.16, H, 0.04); g.fill(); } });
    return;
  }
  // framed (RCC), vent (unfinished), arch (institutional)
  const W = s.window === 'vent' ? 1.1 : 1.35, H = s.window === 'vent' ? 1.0 : s.window === 'arch' ? 2.0 : 1.5, sill = y0 + (s.window === 'vent' ? 0.95 : 0.8);
  const shutter = r() < 0.6;
  lay(P, (g: Ctx) => {
    g.fillStyle = frame;
    for (const x of xs) {
      g.beginPath(); rr(g, x - W / 2 - 0.2, sill - 0.14, W + 0.4, 0.18, 0.04); g.fill();               // projecting sill
      g.beginPath(); if (s.window === 'arch') arch(g, x - W / 2 - 0.12, sill, W + 0.24, H + 0.2); else rr(g, x - W / 2 - 0.12, sill, W + 0.24, H + 0.12, 0.05); g.fill();
    }
  }, frame, { depth: 0.45, shadow: 1, lip: 1, shade: 0 });
  lay(P, (g: Ctx) => {
    g.fillStyle = s.pane;
    for (const x of xs) { g.beginPath(); if (s.window === 'arch') arch(g, x - W / 2, sill + 0.06, W, H + 0.06); else rr(g, x - W / 2, sill + 0.06, W, H - 0.04, 0.04); g.fill(); }
  }, s.pane, { depth: 0.3, shadow: 0.7, lip: 0.6, shade: 0 });
  // the shutters, open against the wall, in the contrasting accent (a muntin line printed on each leaf)
  if (shutter) {
    lay(P, (g: Ctx) => {
      g.fillStyle = accent;
      for (const x of xs) { g.fillRect(x - W / 2 - 0.5, sill + 0.02, 0.36, H + 0.1); g.fillRect(x + W / 2 + 0.14, sill + 0.02, 0.36, H + 0.1); }
    }, accent, { depth: 0.4, shadow: 1, lip: 1, shade: 0 });
    P.draw((g: Ctx) => {
      g.strokeStyle = shade(accent, -0.35); g.globalAlpha = 0.6; g.lineWidth = 0.035;
      for (const x of xs) for (const sx of [x - W / 2 - 0.32, x + W / 2 + 0.32]) { g.beginPath(); g.moveTo(sx, sill + 0.15); g.lineTo(sx, sill + H - 0.05); g.stroke(); }
    });
  }
  mask.push((g, id) => { for (const x of xs) { g.fillStyle = id(); g.beginPath(); if (s.window === 'arch') arch(g, x - W / 2, sill + 0.06, W, H + 0.06); else rr(g, x - W / 2, sill + 0.06, W, H - 0.04, 0.04); g.fill(); } });
}

/** The ground floor: shops, doors, arcades. Bays line up with the windows above. Every kind of part is one layer across all bays. */
function groundFloor(P: any, s: Spec, r: () => number, v: number, mask: Mask[]): void {
  const bay = CELL_M / s.bays;
  const accentA = s.shutters[v % s.shutters.length]!;
  const signCol = s.signs[(v + 1) % s.signs.length]!;
  const frame = shade(s.frame, -0.05);
  const openW = Math.min(bay - 0.7, 3.0);
  const shopTop = 2.35;
  const kinds = Array.from({ length: s.bays }, (_, b) => (s.shop === 'shutter' ? (b % 2 ? 'door' : 'shutter') : s.shop));
  const cxs = kinds.map((_, b) => bay * (b + 0.5));
  // the openings: a framed dark recess in the wall
  lay(P, (g: Ctx) => {
    g.fillStyle = frame;
    cxs.forEach((cx) => { g.beginPath(); rr(g, cx - openW / 2 - 0.16, 0.34, openW + 0.32, shopTop - 0.18, 0.06); g.fill(); });
  }, frame, { depth: 0.5, shadow: 1.1, lip: 1, shade: 0 });
  lay(P, (g: Ctx) => {
    cxs.forEach((cx, b) => {
      const kind = kinds[b];
      g.fillStyle = kind === 'glass' ? shade(s.pane, 0.1) : kind === 'door' || kind === 'timber' ? shade(M.timber, -0.1) : '#3B2A1F';
      g.beginPath(); rr(g, cx - openW / 2, 0.34, openW, shopTop - 0.34, 0.04); g.fill();
    });
  }, '#3B2A1F', { depth: 0.3, shadow: 0.5, lip: 0.5, shade: 0 });
  // what fills them: roll-up shutters (slats in the accent), plank doors, arches, glass shopfronts
  lay(P, (g: Ctx) => {
    cxs.forEach((cx, b) => {
      const kind = kinds[b];
      if (kind === 'shutter') {
        for (let y = 0.34, i = 0; y < shopTop - 0.55; y += 0.2, i++) { g.fillStyle = i % 2 ? shade(accentA, -0.08) : accentA; g.fillRect(cx - openW / 2 + 0.03, y, openW - 0.06, 0.18); }
      } else if (kind === 'timber' || kind === 'door') {
        const lw = (openW - 0.1) / 2;
        for (let l = 0; l < 2; l++) {
          g.fillStyle = l ? shade(accentA === M.timber ? M.timber : accentA, 0.05) : shade(accentA, -0.12);
          g.fillRect(cx - openW / 2 + 0.05 + l * lw, 0.4, lw - 0.02, shopTop - 0.5);
        }
      } else if (kind === 'arcade') {
        g.fillStyle = shade(s.beam, 0.1); g.beginPath(); g.moveTo(cx - openW / 2 - 0.16, shopTop); g.arc(cx, shopTop, openW / 2 + 0.16, Math.PI, 0, false); g.closePath(); g.fill();
      } else if (kind === 'glass') {
        g.fillStyle = s.frame; g.fillRect(cx - 0.05, 0.4, 0.1, shopTop - 0.5); g.fillRect(cx - openW / 2, 1.2, openW, 0.08);
      }
    });
  }, accentA, { depth: 0.3, shadow: 0.8, lip: 0.8, shade: 0 });
  P.draw((g: Ctx) => {
    g.strokeStyle = shade(M.timber, -0.5); g.globalAlpha = 0.55; g.lineWidth = 0.03;
    cxs.forEach((cx, b) => { if (kinds[b] === 'timber' || kinds[b] === 'door') for (const x of [cx - openW * 0.25, cx + openW * 0.25]) { g.beginPath(); g.moveTo(x, 0.5); g.lineTo(x, shopTop - 0.2); g.stroke(); } });
  });
  // the blank signboards above the openings (no lettering: a plate in marigold or flag blue with a pale border)
  const signs = cxs.filter((_, b) => s.shop !== 'arcade' || b === 0);
  lay(P, (g: Ctx) => {
    g.fillStyle = signCol;
    signs.forEach((cx) => { g.beginPath(); rr(g, cx - openW / 2 - 0.3, shopTop + 0.14, openW + 0.6, 0.5, 0.06); g.fill(); });
  }, signCol, { depth: 0.55, shadow: 1.1, lip: 1, shade: 0, rim: 0.5 });
  P.draw((g: Ctx) => { g.strokeStyle = shade(signCol, 0.4); g.globalAlpha = 0.7; g.lineWidth = 0.03; signs.forEach((cx) => { g.beginPath(); rr(g, cx - openW / 2 - 0.2, shopTop + 0.22, openW + 0.4, 0.34, 0.04); g.stroke(); }); });
  // a shop bulb: the opening lights (shutters stay dark); doors show a lit slit
  mask.push((g, id) => {
    cxs.forEach((cx, b) => { if (kinds[b] === 'shutter') return; g.fillStyle = id(); g.beginPath(); rr(g, cx - openW / 2 + 0.2, 0.7, openW - 0.4, kinds[b] === 'glass' ? 1.4 : 1.0, 0.04); g.fill(); });
  });
  // ornaments: a marigold garland sagging across the lintel, and a tika smear by the first door
  if (r() < s.garland) {
    const gy = shopTop + 0.9, x0 = (r() < 0.5 ? 0.3 : 2.6), x1 = x0 + 4.6;
    lay(P, (g: Ctx) => {
      for (let i = 0; i <= 26; i++) {
        const t = i / 26, x = x0 + (x1 - x0) * t, sag = Math.sin(t * Math.PI) * 0.35;
        g.fillStyle = i % 3 === 0 ? shade(M.marigold, 0.25) : i % 3 === 1 ? M.marigold : shade(M.marigold, -0.2);
        g.beginPath(); g.arc(x, gy - sag, 0.11, 0, 7); g.fill();
      }
    }, M.marigold, { depth: 0.3, shadow: 1, lip: 0.8, shade: 0 });
  }
  if (r() < 0.5) {
    const tx = bay * 0.5 + openW / 2 + 0.28;
    lay(P, (g: Ctx) => { g.fillStyle = '#A8322A'; g.beginPath(); g.ellipse(tx, 1.55, 0.09, 0.14, 0.2, 0, 7); g.fill(); g.beginPath(); g.arc(tx + 0.02, 1.3, 0.05, 0, 7); g.fill(); }, '#A8322A', { depth: 0.2, shadow: 0.4, lip: 0, shade: 0, alpha: 0.9 });
  }
}


/** The plain strip above the eaves for gable walls, and a vent. */
function paintGable(P: any, s: Spec): void {
  lay(P, (g: Ctx) => { g.fillStyle = shade(s.beam, -0.05); g.fillRect(0, BANDS.gable[0], CELL_M, 0.12); }, s.beam, { depth: 0.2, shadow: 0.6, lip: 0.6, shade: 0, alpha: 0.9 });
}

/** The window mask canvas for a print: same size, one id per pane in the alpha channel (stored as grey). */
function paintMask(P: any, r: () => number, masks: Mask[]): void {
  const id = idMaker(r);
  P.glow((gc: Ctx) => { for (const m of masks) m(gc, id); });
}

/** Builds one facade print (cell CELL_PX square), with its pane mask. */
export function paintFacade(style: FacadeStyle, variant: number): PrintResult {
  const t0 = performance.now();
  const s = SPECS[style];
  const seed = 1000 + FACADE_STYLES.indexOf(style) * 97 + variant * 13;
  const r = (R = seeded(seed));
  const tone = (variant - 2) * 0.018 + (r() - 0.5) * 0.03;
  const masks: Mask[] = [];
  const pts: [number, number][] = [[0, 0], [CELL_M, 0], [CELL_M, CELL_M], [0, CELL_M]];
  const card = printCard(pts, {
    pxPerUnit: PX_PER_M, seed, tooth: 0, sheet: null, maxPx: 4096,
    paint: (P: any) => {
      paintBase(P, s, r, tone);
      paintStructure(P, s, tone * 0.5);
      windows(P, s, r, variant, masks);
      groundFloor(P, s, r, variant, masks);
      paintGable(P, s);
      paintMask(P, r, masks);
    },
  });
  return { canvas: card.canvas, mask: card.glow, ms: performance.now() - t0 };
}

// ---------------------------------------------------------------------------------------------------------------
// roofs
// ---------------------------------------------------------------------------------------------------------------

/**
 * A roof print, 8 x 8 m. `flat`: a poured slab in two tones with pavers, stains and a low parapet's darker rim
 * is NOT printed (the wall's coping card is the parapet); `tin`: corrugated sheets with rust and a few patched
 * sheets; `tile`: kraft card cut into overlapping rows of scalloped tiles, three tones per row, the ridge row darker.
 */
export function paintRoof(kind: RoofKind, variant: number): PrintResult {
  const t0 = performance.now();
  const seed = 5000 + ROOF_KINDS.indexOf(kind) * 131 + variant * 17;
  const r = (R = seeded(seed));
  const pts: [number, number][] = [[0, 0], [CELL_M, 0], [CELL_M, CELL_M], [0, CELL_M]];
  const card = printCard(pts, {
    pxPerUnit: PX_PER_M, seed, tooth: 0, sheet: null, maxPx: 4096,
    paint: (P: any) => {
      if (kind === 'flat') {
        const base = shade(M.rcc, (variant - 2) * 0.03), pale = shade(base, 0.2), dark = shade(base, -0.3);
        P.fill(dark); // the joints between poured bays show the darker slab edge
        lay(P, (g: Ctx) => {
          // poured bays: slabs 2 m wide with a recessed joint, alternating tone
          for (let y = 0; y < CELL_M; y += 2) for (let x = 0; x < CELL_M; x += 2) { g.fillStyle = (x + y) % 4 ? pale : base; g.fillRect(x + 0.08, y + 0.08, 1.84, 1.84); }
        }, pale, { depth: 0.3, shadow: 0.6, lip: 0.8, shade: 0 });
        // a few small water stains: quiet, in the darker tone
        lay(P, (g: Ctx) => {
          g.fillStyle = dark;
          for (let i = 0; i < 3 + (variant % 3); i++) { g.beginPath(); g.ellipse(r() * CELL_M, r() * CELL_M, 0.4 + r() * 0.5, 0.25 + r() * 0.3, r() * 3, 0, 7); g.fill(); }
        }, dark, { depth: 0.2, shadow: 0, lip: 0, shade: 0, alpha: 0.28 });
        // a patch of tar paper in the contrasting ink and a laid-out cloth of marigold on some roofs
        lay(P, (g: Ctx) => { g.fillStyle = '#7A6F63'; g.fillRect(1 + r() * 5, 1 + r() * 5, 0.9 + r() * 0.4, 0.6); }, '#7A6F63', { depth: 0.3, shadow: 1, lip: 0.8, shade: 0 });
        if (variant % 2 === 0) lay(P, (g: Ctx) => { g.fillStyle = M.marigold; g.fillRect(1 + r() * 6, 1 + r() * 6, 0.8, 0.5); }, M.marigold, { depth: 0.3, shadow: 1, lip: 0.8, shade: 0 });
      } else if (kind === 'tin') {
        const base = '#7A93A6', alt = '#5F7A8E';
        P.fill(alt);
        lay(P, (g: Ctx) => { for (let x = 0; x < CELL_M; x += 0.32) { g.fillStyle = shade(base, 0.1 + 0.02 * variant); g.fillRect(x, 0, 0.14, CELL_M); g.fillStyle = base; g.fillRect(x + 0.14, 0, 0.18, CELL_M); } }, base, { depth: 0.2, shadow: 0.5, lip: 0.7, shade: 0 });
        lay(P, (g: Ctx) => { g.fillStyle = '#8F6B4E'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(r() * CELL_M, r() * CELL_M, 0.5 + r() * 0.8, 0.3 + r() * 0.5, r() * 3, 0, 7); g.fill(); } }, '#8F6B4E', { depth: 0.2, alpha: 0.5, lip: 0.4, shade: 0 });
        lay(P, (g: Ctx) => { g.fillStyle = shade(base, -0.18); g.fillRect(r() * 5, 1 + r() * 5, 2.2, 1.6); }, base, { depth: 0.35, shadow: 1, lip: 0.9, shade: 0 });
      } else {
        const base = shade(M.kraft, (variant - 2) * 0.03), a = shade(base, 0.1), b = shade(base, -0.12);
        P.fill(b);
        const rows = 20, rh = CELL_M / rows, tw = 0.5;
        // laid from the top row down so each scalloped lower edge overlaps the row below
        const picks = Array.from({ length: rows * 20 }, () => Math.floor(r() * 3)), cols3 = [a, base, shade(base, -0.06)];
        lay(P, (g: Ctx) => {
          for (let row = rows - 1; row >= 0; row--) {
            const y = row * rh, off = (row % 2) * tw * 0.5;
            for (let c = 0, x = -tw + off; x < CELL_M; x += tw, c++) {
              g.fillStyle = cols3[picks[row * 20 + c]!]!;
              g.beginPath(); g.moveTo(x, y + rh * 1.6); g.lineTo(x, y + rh * 0.55); g.arc(x + tw / 2, y + rh * 0.55, tw / 2, Math.PI, 0, true); g.lineTo(x + tw, y + rh * 1.6); g.closePath(); g.fill();
            }
          }
        }, base, { depth: 0.25, shadow: 0.9, lip: 1, shade: 0, rim: 0.3 });
        // a few moss-stained tiles in the contrasting green
        lay(P, (g: Ctx) => { g.fillStyle = shade(M.moss, 0.15); for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(r() * CELL_M, r() * CELL_M, 0.25 + r() * 0.25, 0.15 + r() * 0.15, r() * 3, 0, 7); g.fill(); } }, M.moss, { depth: 0.15, alpha: 0.32, lip: 0.4, shade: 0 });
      }
    },
  });
  return { canvas: card.canvas, mask: null, ms: performance.now() - t0 };
}
