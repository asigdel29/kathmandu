/**
 * Shared paper drawing for the minimap and the full map (Canvas 2D): the tone palettes, a cardstock sheet with its
 * fibre, cut-paper marks (a pale lip upper-left, a thin dark cut line, a short warm shadow) and the torn print edge.
 * Colours come from the project palette (docs/paper-spec.md); nothing is pure black or white.
 */
import { paperSheet } from '../paper/lib/paperkit-2d.js';
import type { Pt } from '../paper/lib/paperkit-2d.js';

export type Tone = 'day' | 'dusk' | 'night';

export interface MapPalette {
  /** The card the map is printed on (cream, never white). */
  card: string;
  /** Multiplied over the card inside the torn print edge: the printed ground. */
  print: string;
  /** The tint of city-lot cells on the full map, and of the ground between them. */
  cell: string;
  ground: string;
  lip: string;
  cut: string;
  ink: string;
  shadow: string;
  brick: string;
  brickDeep: string;
  timber: string;
  marigold: string;
  flag: string;
  path: string;
}

const BASE = { lip: '#F8F0DE', cut: '#3B2A1F', ink: '#2E2520', brick: '#B0533A', brickDeep: '#8E3F2D', timber: '#5A3A28', marigold: '#E8902B', flag: '#3F7DB3' };
const PALETTES: Record<Tone, MapPalette> = {
  day: { ...BASE, card: '#EFE3C9', print: '#EADFC6', cell: '#E9DDC2', ground: '#D9CBB0', shadow: '185,135,83', path: '#8C7556' },
  dusk: { ...BASE, card: '#E9D9BE', print: '#E4D4B8', cell: '#E3D2B6', ground: '#D2C2A2', shadow: '155,110,138', path: '#85705A' },
  night: { ...BASE, card: '#CDBF9F', print: '#CABB99', cell: '#C8B997', ground: '#B8A987', shadow: '43,53,86', path: '#74634E' },
};
export const palette = (tone: Tone): MapPalette => PALETTES[tone];

const sheets = new Map<string, HTMLCanvasElement>();
/** A cached cardstock sheet (fibre, mottle, tooth) in the given colour. */
export function cardSheet(color: string, seed = 5, size = 512): HTMLCanvasElement {
  const key = `${color}|${seed}|${size}`;
  let c = sheets.get(key);
  if (!c) { c = paperSheet({ size, color, seed }) as HTMLCanvasElement; sheets.set(key, c); }
  return c;
}

export function pathOf(pts: readonly Pt[]): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => { if (i === 0) p.moveTo(x, y); else p.lineTo(x, y); });
  p.closePath();
  return p;
}

export interface CutOpts { lit?: number; line?: number; shadow?: number; shadowRgb?: string; pal: MapPalette }

/**
 * One cut-paper mark: a short warm shadow, the pale sheet, the coloured sheet shifted off it so a lip shows on the
 * upper-left edges only, and the thin dark cut line. `path` is in local units; it is drawn at (x, y) turned by `rot`.
 */
export function cutPiece(ctx: CanvasRenderingContext2D, path: Path2D, x: number, y: number, rot: number, scale: number, fill: string, { lit = 1.6, line = 1.8, shadow = 2.4, pal }: CutOpts): void {
  const place = (dx: number, dy: number) => { ctx.translate(x + dx, y + dy); ctx.rotate(rot); ctx.scale(scale, scale); };
  const inv = 1 / scale;
  ctx.save();
  place(shadow * 0.6, shadow);
  ctx.fillStyle = `rgba(${pal.shadow},.45)`; ctx.fill(path);
  ctx.restore();
  ctx.save();
  place(0, 0);
  ctx.fillStyle = pal.lip; ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  // the sheet shifts down-right in screen space; rotate that shift back into the mark's own space
  const c = Math.cos(-rot), s = Math.sin(-rot);
  const sx = (lit * c - lit * s) * inv, sy = (lit * s + lit * c) * inv;
  ctx.translate(sx, sy);
  ctx.fillStyle = fill; ctx.fill(path);
  ctx.restore();
  ctx.lineJoin = 'round'; ctx.lineWidth = line * inv; ctx.strokeStyle = `${pal.cut}d9`; ctx.stroke(path);
  ctx.restore();
}

/** The marigold mission marker: a disc with an ink dot. */
export function markerPath(): Path2D { const p = new Path2D(); p.arc(0, 0, 1, 0, Math.PI * 2); return p; }
export function diamondPath(): Path2D { const p = new Path2D(); p.moveTo(0, -1); p.lineTo(1, 0); p.lineTo(0, 1); p.lineTo(-1, 0); p.closePath(); return p; }
/** The player's arrow, pointing up. */
export function arrowPath(): Path2D { const p = new Path2D(); p.moveTo(0, -1); p.lineTo(0.68, 0.82); p.lineTo(0, 0.42); p.lineTo(-0.68, 0.82); p.closePath(); return p; }

/** Pale torn-paper fringe along a torn outline: a soft pale band plus short fibres standing off the edge. */
export function fibreFringe(ctx: CanvasRenderingContext2D, pts: readonly Pt[], center: Pt, pal: MapPalette, width: number, seed = 1): void {
  const path = pathOf(pts);
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = `${pal.lip}b8`; ctx.lineWidth = width; ctx.stroke(path);
  let a = seed >>> 0 || 1;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  ctx.lineWidth = Math.max(1, width * 0.2);
  for (let i = 0; i < pts.length; i += 2) {
    const [x, y] = pts[i]!;
    const dx = x - center[0], dy = y - center[1], d = Math.hypot(dx, dy) || 1;
    const len = width * (0.35 + rnd() * 0.9);
    ctx.strokeStyle = rnd() < 0.8 ? `${pal.lip}99` : `${pal.ink}22`;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (dx / d) * len + (rnd() - 0.5) * len * 0.6, y + (dy / d) * len + (rnd() - 0.5) * len * 0.6); ctx.stroke();
  }
  ctx.restore();
}
