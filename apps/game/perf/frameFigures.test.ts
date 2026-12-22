import { expect, it } from 'vitest';
import { viewFigures } from './frameFigures.ts';
import type { FrameSample } from './summary.ts';

const at = (t: number, draws: number, extra: Partial<FrameSample> = {}): FrameSample => ({ t, draws, ...extra });

it('gives the median draws and triangles of the frames that drew in the window', () => {
  const f = [at(0, 100), at(10, 120, { tris: 5 }), at(20, 0), at(30, 140, { tris: 9 }), at(40, 130, { tris: 7 }), at(50, 999)];
  const v = viewFigures(f, { from: 5, to: 45 });
  expect(v.draws).toBe(130); // 120, 130, 140: the frame that drew nothing is not one the view drew
  expect(v.tris).toBe(7);
});

it('gives the upload time per frame: p95 and the worst', () => {
  const f: FrameSample[] = [];
  for (let i = 0; i < 100; i++) f.push(at(i * 16, 50, { upMs: i === 50 ? 12 : i % 10 === 0 ? 2 : 0.1 }));
  const v = viewFigures(f, { from: -1, to: 2000 });
  expect(v.uploadMaxMs).toBe(12);
  expect(v.uploadP95Ms).toBeCloseTo(2, 5);
});

it('gives the heap a frame allocates: the growth between frames, a collection not counted', () => {
  const kb = 1024;
  const heap = [1000, 1010, 1020, 900, 910, 920].map((k) => k * kb); // grows 10 KB a frame; the drop is a collection
  const f = heap.map((h, i) => at(i * 16, 10, { heap: h }));
  const v = viewFigures(f, { from: -1, to: 1000 });
  expect(v.allocKbPerFrame).toBeCloseTo(10, 5);
});

it('reads zero for a window with no frames and for a recorder without the new fields', () => {
  expect(viewFigures([], { from: 0, to: 10 })).toEqual({ draws: 0, tris: 0, uploadP95Ms: 0, uploadMaxMs: 0, allocKbPerFrame: 0 });
  const v = viewFigures([at(1, 5), at(2, 5)], { from: 0, to: 10 });
  expect(v.uploadMaxMs).toBe(0);
  expect(v.allocKbPerFrame).toBe(0);
});
