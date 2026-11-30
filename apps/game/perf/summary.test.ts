import { expect, it } from 'vitest';
import { bytesBefore, compare, drawRate, isWorld, longTaskTotals, median, type FrameSample, type Result, SLOW_FRAME_MS, table, walkStats } from './summary.ts';

/** Frame callbacks every `step` ms from `from` to `to`, drawing in each unless `draws(t)` says otherwise. */
function frames(from: number, to: number, step = 16.7, draws: (t: number) => number = () => 5): FrameSample[] {
  const out: FrameSample[] = [];
  for (let t = from; t <= to; t += step) out.push({ t, draws: draws(t) });
  return out;
}

it('counts drawn frames per second, the worst interval and the slow frames of the walking windows', () => {
  const f = [...frames(0, 1000), { t: 1100, draws: 3 }, ...frames(1116.7, 2000)];
  const s = walkStats(f, [{ from: 0, to: 2000 }]);
  expect(s.seconds).toBe(2);
  expect(s.worstMs).toBeGreaterThan(100);
  expect(s.worstMs).toBeLessThan(120);
  expect(s.slow).toBe(1);
  expect(s.fps).toBeGreaterThan(55);
  expect(s.fps).toBeLessThan(61);
});

it('does not count a frame in which nothing was drawn', () => {
  const f = frames(0, 2000, 16.7, (t) => (t > 1000 ? 0 : 4));
  const s = walkStats(f, [{ from: 0, to: 2000 }]);
  expect(s.drawn).toBeLessThan(s.frames / 2 + 2);
  expect(s.fps).toBeLessThan(31);
});

it('adds the windows of the two walks', () => {
  const f = frames(0, 5000);
  const s = walkStats(f, [{ from: 0, to: 1000 }, { from: 3000, to: 4000 }]);
  expect(s.seconds).toBe(2);
  expect(s.fps).toBeGreaterThan(55);
});

it('the slow threshold sits above one 60 Hz frame and below two', () => {
  expect(SLOW_FRAME_MS).toBeGreaterThan(16.7 * 1.5);
  expect(SLOW_FRAME_MS).toBeLessThan(16.7 * 2.1);
});

it('measures the pause screen only after the settling seconds', () => {
  // draws for 3 s, then none: 0 fps once settled, but 30 fps over the whole 10 s window if the settle is not skipped.
  const f = frames(0, 10_000, 16.7, (t) => (t <= 3000 ? 4 : 0));
  expect(drawRate(f, { from: 0, to: 10_000 }, 3)).toBe(0);
  expect(drawRate(f, { from: 0, to: 10_000 })).toBeGreaterThan(15);
  expect(drawRate(f, { from: 0, to: 2000 }, 3)).toBe(0);
});

it('totals long tasks', () => {
  expect(longTaskTotals([])).toEqual({ count: 0, totalMs: 0, worstMs: 0 });
  expect(longTaskTotals([{ start: 1, duration: 80 }, { start: 9, duration: 120 }])).toEqual({ count: 2, totalMs: 200, worstMs: 120 });
});

it('sums only what had arrived by the first frame', () => {
  const r = [{ name: 'a', responseEnd: 100, transferSize: 1000 }, { name: 'b', responseEnd: 900, transferSize: 5000 }, { name: 'c', responseEnd: 1001, transferSize: 7 }];
  expect(bytesBefore(r, 1000)).toEqual({ bytes: 6000, requests: 2 });
});

it('splits the app from the world by path', () => {
  const r = [{ name: 'http://h/assets/index.js', responseEnd: 1, transferSize: 10 }, { name: 'http://h/world/tiles/x14_y17/buildings.glb', responseEnd: 2, transferSize: 90 }];
  expect(bytesBefore(r, 10, (x) => !isWorld(x))).toEqual({ bytes: 10, requests: 1 });
  expect(bytesBefore(r, 10, isWorld)).toEqual({ bytes: 90, requests: 1 });
});

const run = (label: string): Result => ({
  label, gpu: 'Apple M6', viewport: '1280x720', appBytesBeforeFirstFrame: 2_457_600, appRequestsBeforeFirstFrame: 31, worldBytesBeforeFirstFrame: 30_000_000, worldRequestsBeforeFirstFrame: 120, firstFrameS: 4.123, walkFps: 24.46, worstFrameMs: 150.2, slowFrames: 40,
  longTasks: 12, longTaskMs: 900, pauseFps: 15, heapMb: 700, heapAfterGcMb: 420, bytesTotal: 9_000_000, requestsTotal: 90,
});

it('prints the table with every figure the card names', () => {
  const t = table(run('before'));
  for (const k of ['bytes before the first frame, app', 'bytes before the first frame, world', 'first frame of the city', 'fps while walking', 'worst frame', 'frames over 33 ms', 'long tasks', 'JS heap at the end']) expect(t).toContain(k);
  expect(t).toContain('2400 KB (31 requests)');
  expect(t).toContain('29297 KB (120 requests)');
  expect(t).toContain('24.5');
  expect(t).toContain('700 MB (420 MB after a collection)');
});

it('prints two runs side by side', () => {
  const b = run('after'); b.walkFps = 59.9; b.pauseFps = 0;
  const t = compare(run('before'), b);
  expect(t.split('\n')[0]).toBe('| metric | before | after |');
  expect(t).toContain('| fps on the pause screen, after it settles | 15.0 | 0.0 |');
});

it('takes the median of every figure over several runs, the middle one of three and the mean of the middle two of four', () => {
  const r = (fps: number, heap: number) => ({ ...run('x'), walkFps: fps, heapMb: heap });
  const three = median([r(10, 300), r(50, 100), r(30, 200)]);
  expect(three.walkFps).toBe(30);
  expect(three.heapMb).toBe(200);
  expect(three.label).toBe('x');
  expect(median([r(10, 1), r(20, 1), r(30, 1), r(60, 1)]).walkFps).toBe(25);
  expect(median([r(7, 1)]).walkFps).toBe(7);
});
