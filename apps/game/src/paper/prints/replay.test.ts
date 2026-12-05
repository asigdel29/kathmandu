import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setDrawingHook, setPrintHook } from '../lib/paperkit-2d.js';
import { prepaint, printSig, releasePrints, replayPrints, type PrintRecord } from './replay.ts';

/** A canvas that only counts what is drawn onto it. */
const canvases: { w: number; h: number; draws: number }[] = [];
const fakeDocument = {
  createElement: () => {
    const c = { width: 0, height: 0, draws: 0, getContext: () => ({ drawImage: () => { c.draws++; } }) };
    canvases.push(c as unknown as { w: number; h: number; draws: number });
    return c;
  },
};
const picture = () => ({ width: 8, height: 4, close: vi.fn() }) as unknown as ImageBitmap;

const PTS: [number, number][] = [[0, 0], [1, 0], [1, 1]];
const record = (): PrintRecord => ({ sig: printSig(PTS, { pxPerUnit: 8 }), image: picture(), glow: picture(), box: { x0: 0, y0: 0, x1: 1, y1: 1, w: 1, h: 1 } as PrintRecord['box'], pxPerUnit: 8, mean: '#aaa' });

beforeEach(() => { canvases.length = 0; vi.stubGlobal('document', fakeDocument); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); setPrintHook(null); setDrawingHook(null); });

it('copies a record onto canvases once, ahead of the replay', () => {
  const r = record();
  prepaint(r); prepaint(r);
  expect(canvases).toHaveLength(2); // the picture and its glow, once
  expect(canvases.every((c) => c.draws === 1)).toBe(true);
  expect((r.image as ImageBitmap).close).toHaveBeenCalledTimes(1);
});

it('answers a print from the canvases it was given, without drawing again', async () => {
  const { printCard } = await import('../lib/paperkit-2d.js');
  const r = record();
  prepaint(r);
  const before = canvases.length;
  const out = replayPrints([r], () => printCard(PTS, { pxPerUnit: 8, paint: () => { throw new Error('drawn on the spot'); } } as never));
  expect(out.stats).toEqual({ hit: 1, miss: 0 });
  expect(out.result.canvas).toBe(r.canvas);
  expect(out.result.glow).toBe(r.glowCanvas);
  expect(canvases).toHaveLength(before); // nothing was copied by the replay
});

it('releases the canvases of a record that was never used', () => {
  const r = record();
  prepaint(r);
  const c = r.canvas as unknown as { width: number };
  c.width = 512;
  releasePrints([r]);
  expect(c.width).toBe(1);
  expect(r.canvas).toBeUndefined();
});

it('records a hand-painted canvas in the worker and answers it from the record on the main thread', async () => {
  const { printedCanvas, recordPrints } = await import('./replay.ts');
  const draw = vi.fn();
  const { result, records } = recordPrints(() => printedCanvas('page:abc', 30, 20, draw), () => picture());
  expect(draw).toHaveBeenCalledTimes(1);
  expect(records.map((r) => r.sig)).toEqual(['canvas:page:abc:30x20']);
  expect(result).toBe(canvases[0]);

  // the main thread's second run takes the picture and does not paint
  const again = vi.fn();
  const out = replayPrints(records, () => printedCanvas('page:abc', 30, 20, again));
  expect(again).not.toHaveBeenCalled();
  expect(out.stats).toEqual({ hit: 1, miss: 0 });
  // a page that differs (another key, or another size) is painted on the spot, never taken from the wrong record
  const other = vi.fn();
  const miss = replayPrints(records.length ? [record()] : [], () => printedCanvas('page:xyz', 30, 20, other));
  expect(other).toHaveBeenCalledTimes(1);
  expect(miss.stats.miss).toBe(1);
  // and with no worker or record at all, it is painted at once
  const plain = vi.fn();
  printedCanvas('page:abc', 8, 8, plain);
  expect(plain).toHaveBeenCalledTimes(1);
});

it('a replay that keeps the rest answers one print per step, each record once', async () => {
  const { printCard } = await import('../lib/paperkit-2d.js');
  const a = record(), b = { ...record(), sig: printSig(PTS, { pxPerUnit: 16 }) };
  prepaint(a); prepaint(b);
  const paintNever = () => { throw new Error('drawn on the spot'); };
  const first = replayPrints([a, b], () => printCard(PTS, { pxPerUnit: 8, paint: paintNever } as never), undefined, true);
  expect(first.stats).toEqual({ hit: 1, miss: 0 });
  expect(b.canvas).toBeDefined(); // the second record was kept for the next step
  const second = replayPrints([a, b], () => printCard(PTS, { pxPerUnit: 16, paint: paintNever } as never), undefined, true);
  expect(second.stats).toEqual({ hit: 1, miss: 0 });
  expect(second.result.canvas).toBe(b.canvas);
  expect([a, b].every((r) => r.taken)).toBe(true);
});

it('records a traced shape in the worker and answers it from the record on the main thread, without tracing', async () => {
  const { fromDrawing } = await import('../lib/paperkit-2d.js');
  const { recordPrints, drawingSig } = await import('./replay.ts');
  // a stand-in for the canvas the trace draws on: one filled block
  const block = { width: 0, height: 0, getContext: () => ({ setTransform: () => {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }) }) };
  vi.stubGlobal('document', { createElement: () => block });
  vi.spyOn(console, 'warn').mockImplementation(() => {}); // the block fills its whole box, which the trace says
  const opts = { w: 1, h: 1, res: 4, name: 'leg' };
  const draw = vi.fn();
  // in the worker the trace runs and its outline is recorded
  const { result, records } = recordPrints(() => fromDrawing(draw, opts), () => picture());
  expect(draw).toHaveBeenCalledTimes(1);
  expect(result.length).toBeGreaterThan(2);
  expect(records).toHaveLength(1);
  expect(records[0]!.sig).toBe(drawingSig(opts));
  expect(records[0]!.image).toBeUndefined();
  expect(records[0]!.outline).toEqual(result);
  expect(records[0]!.outline).not.toBe(result); // a copy: the build may go on to change what it was given

  // on the main thread the same call is answered from the record, once: no drawing, no tracing
  const again = vi.fn();
  const out = replayPrints(records, () => [fromDrawing(again, opts), fromDrawing(again, opts)]);
  expect(out.result[0]).toEqual(result);
  expect(again).toHaveBeenCalledTimes(1); // only the second call, which has no record left, traced
  expect(out.stats).toEqual({ hit: 0, miss: 0 }); // traces are not counted with prints
  // a shape with other options is never taken from the wrong record
  const other = vi.fn();
  replayPrints([{ ...records[0]! }], () => fromDrawing(other, { ...opts, res: 8 }));
  expect(other).toHaveBeenCalledTimes(1);
});

it('puts pixels a worker read back onto a canvas, and lets go of them', () => {
  const puts: { w: number; h: number }[] = [];
  vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({ putImageData: (d: { width: number; height: number }) => { puts.push({ w: d.width, h: d.height }); } }) }) });
  const pixels = { width: 8, height: 4, data: new Uint8ClampedArray(8 * 4 * 4) };
  const r: PrintRecord = { ...record(), image: pixels, glow: null };
  prepaint(r);
  expect(puts).toEqual([{ w: 8, h: 4 }]);
  expect(r.canvas).toBeDefined();
  expect(pixels.data.length).toBe(0); // the page keeps the canvas, not a second copy of the pixels
});
