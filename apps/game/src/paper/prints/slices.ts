/**
 * Prints drawn on the main thread a slice at a time, ahead of the build that needs them: the way where there is no
 * print worker (or it is off). A build prints its cards inside one synchronous call, a dozen to forty cards of 5-100 ms
 * each, so drawn on the spot a vehicle is one task of up to a second.
 *
 * Here the build is run once per slice. Each run answers the prints made in earlier slices from what they printed,
 * prints the next ones for real until the slice's time is used (at least one, so every run gets on), and answers the
 * rest with a blank card of the right size, never drawn on. A print is so always made in a run where every print before
 * it was answered with the real card (a card's back is painted from its front's colour, say), the same as on the spot.
 * Once a run has needed no blank, the build is replayed from the records (replay.ts): no task draws more than a slice.
 */
import { bbox, setDrawingHook, setPrintHook, type PrintOptions, type PrintResult } from '../lib/paperkit-2d.js';
import { drawingSig, printSig, type PrintRecord } from './replay.ts';

type Pt = readonly [number, number];
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

const NO_BOX = { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 } as unknown as PrintResult['box'];
const canvas = (w: number, h: number): AnyCanvas => {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
};

/** A card of the size the kit would print, never drawn on: what a run answers the prints beyond its slice with. */
function blank(pts: readonly Pt[], o: PrintOptions): PrintResult {
  const box = bbox(pts as [number, number][]);
  const scale = o.scale ?? 1;
  const ppu = Math.min((o.pxPerUnit ?? 64) * scale, (o.maxPx ?? 2048) * scale / Math.max(box.w, box.h));
  return { canvas: canvas(Math.max(2, Math.ceil(box.w * ppu)), Math.max(2, Math.ceil(box.h * ppu))), box, pxPerUnit: ppu, mean: '#cbb89a', glow: null };
}

/**
 * The records of every print `build` makes, drawn here, about `sliceMs` of drawing per task (a card that takes longer
 * has a task to itself), `pace` between the tasks. `build` runs once a slice: give it a build whose result can be dropped.
 */
export async function printInSlices(build: () => void, pace: () => Promise<void>, sliceMs = 24): Promise<PrintRecord[]> {
  const done: { sig: string; r?: PrintResult; outline?: Pt[] }[] = []; // in the order the build asks for them
  for (;;) {
    const t0 = performance.now();
    let at = 0, made = 0, short = false;
    /** The record at `at` when it is this ask's; a build that asked for something else from here on is printed again from here. */
    const known = (sig: string): (typeof done)[number] | undefined => {
      const k = done[at];
      if (k && k.sig === sig) return k;
      if (k) done.length = at;
      return undefined;
    };
    setPrintHook((pts, opts, draw) => {
      const sig = printSig(pts, opts), k = known(sig);
      at++;
      if (k) return k.r!;
      if (!short && (made === 0 || performance.now() - t0 < sliceMs)) { const r = draw(pts, opts); done.push({ sig, r }); made++; return r; }
      short = true;
      return blank(pts, opts);
    });
    // a traced shape (fromDrawing) is what the build's geometry is cut from: traced for real, kept while the run is not short
    setDrawingHook((draw, opts, trace) => {
      const sig = drawingSig(opts), k = known(sig);
      at++;
      if (k) return k.outline!.map((p) => [p[0], p[1]] as [number, number]);
      const outline = trace(draw, opts);
      if (!short) done.push({ sig, outline: outline.map((p) => [p[0], p[1]] as const) });
      return outline;
    });
    try { build(); } finally { setPrintHook(null); setDrawingHook(null); }
    if (!short) break;
    await pace();
  }
  return done.map(({ sig, r, outline }): PrintRecord => r
    ? { sig, canvas: r.canvas, glowCanvas: r.glow ?? undefined, glow: null, box: r.box, pxPerUnit: r.pxPerUnit, mean: r.mean }
    : { sig, outline, glow: null, box: NO_BOX, pxPerUnit: 1, mean: '#000' });
}
