/**
 * Photo mode: the map camera set free inside the lens' limits, and a 1920x1080 frame saved with a printed credit strip.
 * Everything here is pure (no DOM): the UI (`ui/PhotoUi.ts`) and the game wire it to the renderer.
 */
import { clampView, EXPLORE_LIMITS, type View } from '../camera/view.ts';
import { formatTimeParam } from './link.ts';

export const PHOTO_W = 1920;
export const PHOTO_H = 1080;
/** The lens' pitch range (docs/paper-spec.md): below 40 degrees the horizon creeps into the frame, above 54 the page flattens. */
export const PHOTO_TILT_MIN_DEG = 40;
export const PHOTO_TILT_MAX_DEG = 54;
/** A photo is taken of the diorama, not the valley from the sky: distance stays where the page reads as paper cards. */
export const PHOTO_DIST_MIN_M = 40;
export const PHOTO_DIST_MAX_M = 2400;

/** The view Photo mode allows: the map camera's own limits, then pitch 40-54 and a photographable distance. */
export function photoView(v: View): View {
  const c = clampView({ ...v, dist: Math.min(PHOTO_DIST_MAX_M, Math.max(PHOTO_DIST_MIN_M, v.dist)) }, EXPLORE_LIMITS);
  return { ...c, tilt: Math.min(PHOTO_TILT_MAX_DEG, Math.max(PHOTO_TILT_MIN_DEG, c.tilt)) };
}

export const sameView = (a: View, b: View): boolean => a.x === b.x && a.z === b.z && a.dist === b.dist && a.tilt === b.tilt && a.heading === b.heading;

/** `#3a2410` as an `rgba()` string (the strip's shadow takes the world's shadow colour). */
export function hexRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? `rgba(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)}, ${alpha})` : `rgba(58, 36, 16, ${alpha})`;
}

const slugify = (s: string): string => s.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** `kathmandu-boudhanath-1630.png` */
export function photoFileName(place: string, timeOfDay: number): string {
  const slug = slugify(place) || 'valley';
  return `kathmandu-${slug}-${formatTimeParam(timeOfDay).replace(':', '')}.png`;
}

/** The words printed on the strip: where and when, then the map credit that the open data asks for. */
export function creditText(place: string, timeOfDay: number): string {
  return `Kathmandu in paper  ·  ${place}  ·  ${formatTimeParam(timeOfDay)}  ·  Map data © OpenStreetMap contributors`;
}

/** The slice of the 2D canvas API the strip is drawn with (a stub in tests). */
export interface StripContext {
  fillStyle: string | CanvasGradient | CanvasPattern; strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number; font: string; textBaseline: CanvasTextBaseline; shadowColor: string; shadowBlur: number; shadowOffsetX: number; shadowOffsetY: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  save(): void; restore(): void;
}

export interface StripLayout { x: number; y: number; w: number; h: number }

/**
 * Prints the credit strip: a small cream card lying low in the lower-left corner, with a thin dark cut edge and a soft
 * shadow in the world's shadow colour. It stays under a fifth of the frame's width and never touches the frame's edge.
 */
export function drawCreditStrip(ctx: StripContext, w: number, h: number, text: string, shadow = 'rgba(120, 80, 50, 0.45)'): StripLayout {
  const pad = Math.round(h * 0.012), fontPx = Math.round(h * 0.0148), margin = Math.round(h * 0.022);
  ctx.save();
  ctx.font = `600 ${fontPx}px Georgia, 'Times New Roman', serif`;
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  const sw = Math.min(Math.ceil(tw + pad * 2), Math.floor(w * 0.5)), sh = Math.round(fontPx + pad * 1.6);
  const x = margin, y = h - margin - sh;
  ctx.shadowColor = shadow; ctx.shadowBlur = Math.round(h * 0.008); ctx.shadowOffsetX = Math.round(h * 0.003); ctx.shadowOffsetY = Math.round(h * 0.004);
  ctx.fillStyle = '#EFE3C9';
  ctx.fillRect(x, y, sw, sh);
  ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#F8F0DE'; // the pale lip on the lit (upper-left) edges
  ctx.fillRect(x, y, sw, 1); ctx.fillRect(x, y, 1, sh);
  ctx.strokeStyle = '#3B2A1F'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, sw - 1, sh - 1);
  ctx.fillStyle = '#2E2520';
  ctx.fillText(text, x + pad, y + sh / 2 + 1);
  ctx.restore();
  return { x, y, w: sw, h: sh };
}
