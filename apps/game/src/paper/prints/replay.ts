/**
 * Prints drawn once, in a worker, and handed to the main thread as pictures.
 *
 * A paper card is printed by running a paint function on a 2D canvas: 50-250 ms of drawing per card, and a vehicle, a
 * temple or a street prop is a dozen cards. The builders that make them (vehicles, landmarks, street props, the
 * airfield's terminals, the facade prints) are deterministic and sit on the kit's `printCard`. So the whole build runs
 * once in a worker with every print RECORDED, the pictures come back as ImageBitmaps, and the build runs again on the
 * main thread with the kit's print hook answering each `printCard` call from the record, in order. The main thread then
 * only assembles geometry and materials; it never draws.
 *
 * A record answers a call only when its signature (the outline, the resolution, the seed, the options) matches; any
 * call that does not match is drawn on the spot as before, so a builder that differs between the two runs costs time
 * but never shows a wrong card.
 */
import type { PrintOptions, PrintResult } from '../lib/paperkit-2d.js';
import type { DrawingOptions } from '../lib/paperkit-2d.js';
import type { Share } from './jobs.ts';
import { bbox, readbackIsSlow, setDrawingHook, setPrintHook } from '../lib/paperkit-2d.js';

type Pt = readonly [number, number];
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

/**
 * A picture as pixels: what a worker hands over. Reading the pixels back is done in the worker (a thread of its own), and putting them on
 * a canvas here is a copy; handing over a bitmap instead makes the main thread read it back from wherever the worker drew it, a stall per print.
 */
export interface Pixels { width: number; height: number; data: Uint8ClampedArray }
export type Picture = ImageBitmap | Pixels;
const NO_PIXELS = new Uint8ClampedArray(0);
/** Let go of a picture's memory (a bitmap is closed, pixels are dropped). */
export function closePicture(p: Picture | null | undefined): void {
  if (!p) return;
  if ('close' in p) p.close(); else (p as Pixels).data = NO_PIXELS;
}
/** What a picture needs to be transferred rather than copied between threads. */
export function transferablesOf(records: readonly PrintRecord[]): Transferable[] {
  const out: Transferable[] = [];
  for (const r of records) for (const p of [r.image, r.glow]) if (p) out.push('close' in p ? p : (p as Pixels).data.buffer);
  return out;
}

/**
 * One recorded print: its signature and the picture (and the glow picture, when the card has lit panes). A record with an
 * `outline` instead is a traced shape (`fromDrawing`): a build traces its pieces on a canvas and walks the pixels, tens of ms
 * a piece, so the outline is recorded like a print and has no picture.
 */
export interface PrintRecord {
  sig: string;
  image?: Picture; glow: Picture | null;
  outline?: Pt[];
  box: PrintResult['box']; pxPerUnit: number; mean: string;
  /** Its place among all the records of the build, and its sheet's (`Share`): the records of several shares are put in order with them. */
  at?: number; sheet?: number;
  /** The pictures already drawn onto canvases (`prepaint`): the replay then takes them as they are. */
  canvas?: AnyCanvas; glowCanvas?: AnyCanvas;
  /** Answered a print already (a replay kept for the next step of a build done in slices). */
  taken?: boolean;
}

/** Hash of everything that decides a print except the paint function itself. */
export function printSig(pts: readonly Pt[], o: PrintOptions): string {
  let h = 2166136261 >>> 0;
  const mix = (s: string) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; };
  for (const p of pts) mix(`${p[0].toFixed(4)},${p[1].toFixed(4)};`);
  mix(`|${o.pxPerUnit ?? 64}|${o.scale ?? 1}|${o.seed ?? 1}|${o.maxPx ?? 2048}|${o.tooth ?? 0.45}|${o.effects ?? 1}|${o.bleed ?? ''}|${o.sheet ? (o.sheet as AnyCanvas).width : 0}`);
  for (const hole of o.holes ?? []) { mix('#'); for (const p of hole) mix(`${p[0].toFixed(4)},${p[1].toFixed(4)};`); }
  return `${pts.length}:${h.toString(16)}`;
}

/** Signature of a traced shape: its options (the drawing itself is a closure, the same on both threads). */
export function drawingSig(o: DrawingOptions): string {
  return `drawing:${o.name ?? ''}:${o.w ?? 2}x${o.h ?? 2}:${o.res ?? 80}:${o.simplify ?? 0.8}`;
}

/** Move a drawn canvas into a picture. */
export type Detach = (c: AnyCanvas) => Picture;
const detachOffscreen: Detach = (c) => { const g = (c as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D; return { width: c.width, height: c.height, data: g.getImageData(0, 0, c.width, c.height).data }; };

/** A picture taken off its canvas as a bitmap: nothing is read back, so it is what a WebKit worker hands over (see readbackIsSlow). */
export const detachBitmap: Detach = (c) => (c as OffscreenCanvas).transferToImageBitmap();

/**
 * Run `fn` and record every print it makes. Used in the worker. The pictures are taken after `fn` returns, so the build
 * can go on using its canvases (as textures, as the faces of layered cards) until it is done.
 * With a `share`, only its sheets are drawn and recorded: the build gets blank ones for the rest. A back is drawn where its front is,
 * whose colour it takes. Outlines are traced in every share, as the build goes on from them.
 */
export function recordPrints<T>(fn: () => T, detach: Detach = detachOffscreen, share?: Share): { result: T; records: PrintRecord[] } {
  const live: { sig: string; r?: PrintResult; outline?: Pt[]; at: number; sheet: number }[] = [];
  let at = -1, sheet = -1;
  const mine = (): boolean => !share || sheet % share.of === share.part;
  setPrintHook((pts, opts, draw) => {
    at++;
    if (!opts.back) sheet++;
    if (!mine()) return { canvas: mainCanvas(1, 1), glow: null, box: bbox(pts), pxPerUnit: 1, mean: '#000000' };
    const r = draw(pts, opts); live.push({ sig: printSig(pts, opts), r, at, sheet }); return r;
  });
  setDrawingHook((draw, opts, trace) => {
    at++; sheet++;
    const outline = trace(draw, opts);
    if (mine()) live.push({ sig: drawingSig(opts), outline: outline.map((p) => [p[0], p[1]] as const), at, sheet });
    return outline;
  });
  canvasHook = (key, w, h, draw) => {
    at++; sheet++;
    if (!mine()) return mainCanvas(1, 1);
    const c = mainCanvas(w, h); draw(c);
    live.push({ at, sheet, sig: `canvas:${key}:${w}x${h}`, r: { canvas: c, glow: null, box: NO_BOX, pxPerUnit: 1, mean: '#000' } as PrintResult });
    return c;
  };
  let result: T;
  try { result = fn(); } finally { setPrintHook(null); setDrawingHook(null); canvasHook = null; }
  const records = live.map(({ sig, r, outline, at, sheet }): PrintRecord => r
    ? { sig, at, sheet, image: detach(r.canvas), glow: r.glow ? detach(r.glow) : null, box: r.box, pxPerUnit: r.pxPerUnit, mean: r.mean }
    : { sig, at, sheet, outline, glow: null, box: NO_BOX, pxPerUnit: 1, mean: '#000' });
  return { result, records };
}

export interface ReplayStats { hit: number; miss: number }

/**
 * A canvas a builder paints by hand (not through the kit's `printCard`): the ground of a hero's page, say. `key` names
 * everything that decides what is painted. Recorded like a print in the worker, answered from the record on the main
 * thread; with neither (a test, a capture) it is painted on the spot.
 */
type CanvasHook = (key: string, w: number, h: number, draw: (c: AnyCanvas) => void) => AnyCanvas;
let canvasHook: CanvasHook | null = null;
const NO_BOX = { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 } as unknown as PrintResult['box'];

export function printedCanvas(key: string, w: number, h: number, draw: (c: AnyCanvas) => void): AnyCanvas {
  if (canvasHook) return canvasHook(key, w, h, draw);
  const c = mainCanvas(w, h); draw(c); return c;
}

/** Drop a record that will not be used (its pictures are released). */
export function releasePrints(records: readonly PrintRecord[]): void {
  for (const r of records) { closePicture(r.image); closePicture(r.glow); for (const c of [r.canvas, r.glowCanvas]) if (c) { c.width = c.height = 1; } r.canvas = r.glowCanvas = undefined; }
}

const mainCanvas = (w: number, h: number): AnyCanvas => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** A canvas holding a picture. The same kind of context the kit draws with: in WebKit on the GPU, as nothing reads it back there. */
function paint(img: Picture, make: (w: number, h: number) => AnyCanvas): AnyCanvas {
  const c = make(img.width, img.height);
  const g = c.getContext('2d', { willReadFrequently: !readbackIsSlow() }) as CanvasRenderingContext2D;
  if ('close' in img) g.drawImage(img, 0, 0); else g.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
  closePicture(img);
  return c;
}

/**
 * Draw a record's pictures onto canvases now, so that the replay (which runs inside a build, in one go) finds them done.
 * Copying a picture onto a canvas is the slowest part of a replay; a caller that has many records does it a few at a time.
 */
export function prepaint(r: PrintRecord): void {
  if (r.canvas || !r.image) return;
  r.canvas = paint(r.image, mainCanvas);
  if (r.glow) r.glowCanvas = paint(r.glow, mainCanvas);
}

/**
 * Run `fn` with the kit's prints answered from `records`, in order. Returns what `fn` returns and how many prints were
 * answered (`hit`) and how many had to be drawn here (`miss`). Used on the main thread. Pictures not used are released.
 */
export function replayPrints<T>(records: readonly PrintRecord[], fn: () => T, make: (w: number, h: number) => AnyCanvas = mainCanvas, keep = false): { result: T; stats: ReplayStats } {
  const used = new Array<boolean>(records.length).fill(false);
  const stats: ReplayStats = { hit: 0, miss: 0 };
  let cursor = 0;
  setPrintHook((pts, opts, draw) => {
    const sig = printSig(pts, opts);
    let at = -1;
    for (let i = cursor; i < records.length; i++) if (!used[i] && !records[i]!.taken && records[i]!.sig === sig) { at = i; break; }
    if (at < 0) { stats.miss++; return draw(pts, opts); }
    used[at] = true; records[at]!.taken = true; cursor = at + 1; stats.hit++;
    const rec = records[at]!;
    const ready = rec.canvas && make === mainCanvas;
    return { canvas: ready ? rec.canvas! : paint(rec.image!, make), box: rec.box, pxPerUnit: rec.pxPerUnit, mean: rec.mean, glow: ready && rec.glowCanvas ? rec.glowCanvas : rec.glow ? paint(rec.glow, make) : null };
  });
  setDrawingHook((draw, opts, trace) => {
    const sig = drawingSig(opts);
    let at = -1;
    for (let i = cursor; i < records.length; i++) if (!used[i] && !records[i]!.taken && records[i]!.outline && records[i]!.sig === sig) { at = i; break; }
    if (at < 0) return trace(draw, opts);
    used[at] = true; records[at]!.taken = true; cursor = at + 1;
    return records[at]!.outline!.map((p) => [p[0], p[1]] as [number, number]);
  });
  canvasHook = (key, w, h, draw) => {
    const sig = `canvas:${key}:${w}x${h}`;
    const at = records.findIndex((r, i) => !used[i] && !r.taken && r.sig === sig);
    if (at < 0) { stats.miss++; const c = make(w, h); draw(c); return c; }
    used[at] = true; records[at]!.taken = true; stats.hit++;
    const rec = records[at]!;
    return rec.canvas && make === mainCanvas ? rec.canvas : paint(rec.image!, make);
  };
  try {
    return { result: fn(), stats };
  } finally {
    setPrintHook(null); setDrawingHook(null); canvasHook = null;
    if (!keep) records.forEach((r, i) => { if (!used[i] && !r.taken) releasePrints([r]); });
  }
}
