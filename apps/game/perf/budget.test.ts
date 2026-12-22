import { expect, it } from 'vitest';
import { gaps, lateArrivals, longestIn, longTasksAfter, medianValley, report, valleyTable, violations, worstGapAfter, type Budgets, NEVER_S, type ValleyResult } from './budget.ts';

const budgets: Budgets = {
  target: {
    desktop: { firstFrameS: 1.5, bytesBeforeFirstFrameKb: 600, coreJsKb: 250, fps: 59, worstFrameMs: 33, longTasks: 0, heapMb: 250, switchMs: 100, switchLongTaskMs: 50, tileDraws: 3, lateS: 1, paintMs: 100, loadedS: 2, repeatS: 0.5, afterTiles: 0, afterModules: 0, afterWorstFrameMs: 50, mainP95Ms: 2, inputP95Ms: 2, handlerP95Ms: 0.5, drawsPerFrame: 150, coreDraws: 150, uploadP95Ms: 1, allocKbPerFrame: 0, routeMs: 4 },
    phone: { firstFrameS: 3, bytesBeforeFirstFrameKb: 600, coreJsKb: 250, fps: 30, worstFrameMs: 100, longTasks: 0, heapMb: 250, switchMs: 100, switchLongTaskMs: 50, tileDraws: 3, lateS: 1, paintMs: 100, loadedS: 2, repeatS: 0.5, afterTiles: 0, afterModules: 0, afterWorstFrameMs: 50, mainP95Ms: 2, inputP95Ms: 2, handlerP95Ms: 0.5, drawsPerFrame: 150, coreDraws: 150, uploadP95Ms: 1, allocKbPerFrame: 0, routeMs: 4 },
  },
  limit: {
    desktop: { firstFrameS: 4, bytesBeforeFirstFrameKb: 10000, coreJsKb: 2100, fps: 35, worstFrameMs: 3000, longTasks: 120, heapMb: 250, switchMs: 3000, switchLongTaskMs: 100, tileDraws: 4, lateS: 3, paintMs: 400, loadedS: 10, repeatS: 4, afterTiles: 0, afterModules: 0, afterWorstFrameMs: 500, mainP95Ms: 8, inputP95Ms: 4, handlerP95Ms: 1, drawsPerFrame: 900, coreDraws: 260, uploadP95Ms: 4, allocKbPerFrame: 64, routeMs: 4 },
    phone: { firstFrameS: 20, bytesBeforeFirstFrameKb: 10000, coreJsKb: 2100, fps: 10, worstFrameMs: 8000, longTasks: 300, heapMb: 250, switchMs: 8000, switchLongTaskMs: 100, tileDraws: 4, lateS: 3, paintMs: 400, loadedS: 10, repeatS: 4, afterTiles: 0, afterModules: 0, afterWorstFrameMs: 500, mainP95Ms: 8, inputP95Ms: 4, handlerP95Ms: 1, drawsPerFrame: 900, coreDraws: 260, uploadP95Ms: 4, allocKbPerFrame: 64, routeMs: 4 },
  },
};

const run = (over: Partial<ValleyResult> = {}): ValleyResult => ({
  label: 't', profile: 'desktop', gpu: 'Apple M6', viewport: '1920x1080', dpr: 2, hardware: true,
  firstFrameS: 2.3, bytesBeforeFirstFrame: 9326 * 1024, coreJsBeforeFirstFrame: 2047 * 1024, worldBeforeFirstFrame: 7000 * 1024, requestsBeforeFirstFrame: 28,
  exploreFps: 42, walkFps: 40, worstFrameMs: 2500, slowFrames: 90, longTasks: 90, longTaskWorstMs: 2500, longTaskMs: 28000,
  heapMb: 700, heapAfterGcMb: 150, geometries: 900, textures: 1400, maxGeometries: 1200,
  switchWalkMs: 40, switchExploreMs: 1, switchDriveMs: 600, switchLongTaskMs: 40, bytesTotal: 60 * 1048576, tileDrawsLod0: 4, tileDrawsLod1: 4, tileDrawsLod2: 2, drawsPerFrame: 700, lateAt: { street: 0.3, explore: 0.9, maps: 0.9, drive: 1, rides: 1, sky: 1.1, air: 1.2, missions: 0.4 }, lateWorstS: 1.2, trisPerFrame: 2e6, gapExploreMax: 40, gapWalkMax: 40, mainOver17Explore: 0, mainOver17Walk: 0,
  mainExploreP50: 1, mainExploreP95: 3, mainExploreP99: 5, mainExploreMax: 9, mainWalkP50: 1, mainWalkP95: 3, mainWalkP99: 5, mainWalkMax: 9, mainStreamP50: 2, mainStreamP95: 6, mainStreamP99: 9, mainStreamMax: 20,
  inputKeyP50: 0.1, inputKeyP95: 0.3, inputKeyP99: 0.5, inputKeyMax: 1, inputDragP50: 0.1, inputDragP95: 0.3, inputDragP99: 0.5, inputDragMax: 1, inputWheelP50: 0.1, inputWheelP95: 0.3, inputWheelP99: 0.5, inputWheelMax: 1,
  handlerKeyP50: 0.01, handlerKeyP95: 0.05, handlerKeyP99: 0.1, handlerKeyMax: 0.2, handlerDragP50: 0.01, handlerDragP95: 0.05, handlerDragP99: 0.1, handlerDragMax: 0.2, handlerWheelP50: 0.01, handlerWheelP95: 0.05, handlerWheelP99: 0.1, handlerWheelMax: 0.2,
  paintMs: 60, htmlMs: 12, handoffS: 1.8, loadedS: 2.1, bytesToLoaded: 7 * 1048576, startTiles: 11, afterStartTiles: 0, afterOtherTiles: 12, afterModules: 0, afterLateParts: 0, afterWorstFrameMs: 40, afterFramesOver50: 0, afterLongTasks: 0,
  repeatPaintMs: 40, repeatLoadedS: 0.4, repeatBytes: 20 * 1024,
  coreDraws: 140, coreTris: 9e5, uploadP95Ms: 0.5, uploadMaxMs: 9, allocKbWalk: 12, allocKbExplore: 8, routeMs: 1.2, routePackMs: 2, routeNodes: 7752, ...over,
});

it('passes a run inside every limit and reports the targets it does not meet', () => {
  expect(violations(run(), budgets)).toEqual([]);
  const unmet = gaps(run(), budgets).filter((c) => !c.ok).map((c) => c.name);
  expect(unmet).toContain('first frame');
  expect(unmet).toContain('core JS before the first frame');
  expect(unmet).not.toContain('JS heap retained');
  expect(unmet).toContain('main-thread frame p95');
  expect(unmet).toContain('draw calls per frame');
  expect(unmet).not.toContain('input to state p95');
  expect(unmet).not.toContain('input handler p95');
});

it('holds the slower of Explore and Walk to the main-thread limit and the slowest handler to the handler limit; the wait before a handler is printed, never held', () => {
  expect(violations(run({ mainWalkP95: 9 }), budgets).map((c) => c.name)).toEqual(['main-thread frame p95']);
  expect(violations(run({ mainExploreP95: 9 }), budgets).map((c) => c.name)).toEqual(['main-thread frame p95']);
  // an event that landed behind a long frame waited a long time: the same build measures 2 ms in one run and 17 in the next, so it is no gate
  expect(violations(run({ inputDragP95: 25, inputKeyP95: 40 }), budgets)).toEqual([]);
  expect(gaps(run({ inputDragP95: 25 }), budgets).find((c) => c.name === 'input to state p95')).toMatchObject({ ok: false, reportOnly: true });
  expect(report(run({ inputDragP95: 25 }), budgets)).toContain('reported, not held (past the figure)');
  expect(violations(run({ inputWheelP95: 30, handlerWheelP95: 1.5 }), budgets).map((c) => c.name)).toEqual(['input handler p95']); // the wheel's wait is the browser's: only its handler is held
  expect(violations(run({ drawsPerFrame: 1000 }), budgets).map((c) => c.name)).toEqual(['draw calls per frame']);
  // a software renderer's frame time says nothing about a player's
  expect(violations(run({ hardware: false, mainWalkP95: 90, inputKeyP95: 40, drawsPerFrame: 1800 }), budgets)).toEqual([]);
  // but a handler that does real work is a regression on any machine: the check holds it on the CI runner too
  expect(violations(run({ hardware: false, handlerKeyP95: 2 }), budgets).map((c) => c.name)).toEqual(['input handler p95']);
});

it('holds a route search over the loaded tiles to its limit on any machine, and passes a run without the route code', () => {
  expect(violations(run({ routeMs: 4.5 }), budgets).map((c) => c.name)).toEqual(['route search']);
  expect(violations(run({ hardware: false, routeMs: 4.5 }), budgets).map((c) => c.name)).toEqual(['route search']);
  expect(violations(run({ routeMs: -1 }), budgets)).toEqual([]);
  expect(valleyTable(run())).toContain('1.20 ms over 7752 nav nodes (+ 2.00 ms to pack the graph after a tile change)');
});

it('names each figure that is past its limit, and holds the frame rate from below', () => {
  const names = violations(run({ firstFrameS: 4.5, exploreFps: 20, bytesBeforeFirstFrame: 20000 * 1024 }), budgets).map((c) => c.name);
  expect(names).toEqual(['first frame', 'bytes before the first frame', 'fps']);
  // the slower of the two phases counts
  expect(violations(run({ exploreFps: 60, walkFps: 30 }), budgets).map((c) => c.name)).toEqual(['fps']);
});

it('holds the heap that survives a collection, not the garbage the route leaves', () => {
  expect(violations(run({ heapMb: 1500, heapAfterGcMb: 200 }), budgets)).toEqual([]);
  expect(violations(run({ heapAfterGcMb: 260 }), budgets).map((c) => c.name)).toEqual(['JS heap retained']);
});

it('holds a mode switch to the longest of the three and to one long task', () => {
  expect(violations(run({ switchDriveMs: 3500 }), budgets).map((c) => c.name)).toEqual(['mode switch']);
  expect(violations(run({ switchWalkMs: -1 }), budgets).map((c) => c.name)).toEqual(['mode switch']); // never arrived
  expect(violations(run({ switchLongTaskMs: 120 }), budgets).map((c) => c.name)).toEqual(['mode switch long task']);
});

it('does not hold a software renderer to the figures that depend on the machine, but holds the bytes and the heap', () => {
  const slow = run({ hardware: false, firstFrameS: 40, exploreFps: 2, walkFps: 2, worstFrameMs: 9000, longTasks: 900, switchWalkMs: 9000, switchLongTaskMs: 900, bytesBeforeFirstFrame: 20000 * 1024, heapAfterGcMb: 300 });
  expect(violations(slow, budgets).map((c) => c.name)).toEqual(['bytes before the first frame', 'JS heap retained']);
});

it('prints the figures against the limits and the owner targets', () => {
  const r = report(run({ profile: 'phone' }), budgets);
  expect(r).toContain('### phone');
  expect(r).toContain('>= 30.0: met');
  expect(valleyTable(run())).toContain('| time to the first frame of the city | 2.30 s |');
});

it('takes the median of runs figure by figure', () => {
  const m = medianValley([run({ firstFrameS: 2 }), run({ firstFrameS: 9 }), run({ firstFrameS: 3 })]);
  expect(m.firstFrameS).toBe(3);
  expect(m.profile).toBe('desktop');
});

it('counts the long tasks that started after the first frame and the worst gap between frames', () => {
  const tasks = [{ start: 100, duration: 400 }, { start: 3000, duration: 80 }, { start: 3500, duration: 49 }, { start: 5000, duration: 200 }];
  expect(longTasksAfter(tasks, 2000)).toEqual({ count: 2, worstMs: 200, totalMs: 280 });
  expect(longestIn(tasks, 2900, 3600)).toBe(80);
  expect(longestIn(tasks, 1000, 2000)).toBe(0);
  const frames = [0, 16, 32, 48, 600, 616, 700].map((t) => ({ t }));
  expect(worstGapAfter(frames, 20)).toEqual({ worstMs: 552, slow: 2 });
});

it('holds a tile to its draw calls at every detail', () => {
  expect(violations(run({ tileDrawsLod0: 4, tileDrawsLod1: 4, tileDrawsLod2: 2 }), budgets)).toEqual([]); // the limit of this fixture is 4
  expect(violations(run({ tileDrawsLod1: 5 }), budgets).map((c) => c.name)).toEqual(['draw calls per tile']);
  expect(gaps(run({ tileDrawsLod0: 3, tileDrawsLod1: 3, tileDrawsLod2: 1 }), budgets).filter((c) => !c.ok).map((c) => c.name)).not.toContain('draw calls per tile');
  expect(gaps(run({ tileDrawsLod0: 4 }), budgets).filter((c) => !c.ok).map((c) => c.name)).toContain('draw calls per tile');
});

it('reads when each late part arrived after the first frame, and counts one that never did as missing', () => {
  const marks = [{ name: 'ktm:late:street', startTime: 5300 }, { name: 'ktm:late:explore', startTime: 5900 }, { name: 'ktm:ready', startTime: 5000 }, ...['maps', 'drive', 'rides', 'sky', 'air', 'missions', 'audio'].map((n) => ({ name: `ktm:late:${n}`, startTime: 6100 }))];
  const all = lateArrivals(marks, 5000);
  expect(all.at.street).toBeCloseTo(0.3, 6);
  expect(all.at.ready).toBeUndefined();
  expect(all.worstS).toBeCloseTo(1.1, 6);
  const missing = lateArrivals(marks.filter((m) => m.name !== 'ktm:late:air'), 5000);
  expect(missing.worstS).toBe(NEVER_S);
});

it('holds the late parts to their limit and shows each one in the table', () => {
  expect(violations(run({ lateWorstS: 3.5 }), budgets).map((c) => c.name)).toEqual(['late parts']);
  expect(violations(run({ lateWorstS: NEVER_S }), budgets).map((c) => c.name)).toEqual(['late parts']);
  expect(violations(run({ hardware: false, lateWorstS: 9 }), budgets)).toEqual([]); // time says nothing under a software renderer
  expect(valleyTable(run())).toContain('street 0.30, missions 0.40, explore 0.90');
  const m = medianValley([run({ lateAt: { street: 1, sky: 2 } }), run({ lateAt: { street: 3, sky: 4 } }), run({ lateAt: { street: 2 } })]);
  expect(m.lateAt).toEqual({ street: 2 });
});

it('holds the loading figures: the screen painted, the start complete (first and repeat visit) and a quiet first ten seconds', () => {
  expect(violations(run(), budgets)).toEqual([]);
  const names = violations(run({ paintMs: 520, loadedS: 14, repeatLoadedS: 6, afterStartTiles: 2, afterModules: 1, afterWorstFrameMs: 900 }), budgets).map((c) => c.name);
  expect(names).toEqual(['loading screen painted', 'start complete', 'start complete, repeat visit', 'tiles of the first view after the hand-off', 'scripts fetched after the hand-off', 'worst frame after the hand-off']);
});

it('does not hold the loading figures on a software renderer: the screen does not hand off inside the run, so what arrives "after the hand-off" is the first frame\'s own load', () => {
  const names = violations(run({ hardware: false, paintMs: 900, loadedS: 90, afterStartTiles: 2, afterModules: 26 }), budgets).map((c) => c.name);
  expect(names).toEqual([]);
  expect(violations(run({ hardware: true, afterStartTiles: 1, afterModules: 1 }), budgets).map((c) => c.name)).toEqual(['tiles of the first view after the hand-off', 'scripts fetched after the hand-off']);
});

it('reports the loading figures in the table', () => {
  expect(valleyTable(run())).toContain('loading screen painted');
  expect(valleyTable(run())).toContain('start complete, repeat visit');
});

it('holds the draw calls of the core view and the upload time of a frame on a real GPU; the allocation of a frame is printed, never held', () => {
  expect(violations(run({ coreDraws: 300 }), budgets).map((c) => c.name)).toEqual(['draw calls in the core view']);
  expect(violations(run({ uploadP95Ms: 6 }), budgets).map((c) => c.name)).toEqual(['GPU uploads per frame p95']);
  expect(violations(run({ hardware: false, coreDraws: 300, uploadP95Ms: 30 }), budgets)).toEqual([]);
  // a collection's timing moves the figure between runs of one build: it is a pointer to garbage, not a gate
  expect(violations(run({ allocKbWalk: 500 }), budgets)).toEqual([]);
  expect(gaps(run({ allocKbWalk: 30, allocKbExplore: 50 }), budgets).find((c) => c.name === 'heap allocated per frame')).toMatchObject({ value: 50, ok: false, reportOnly: true });
  expect(gaps(run({ coreDraws: 149 }), budgets).find((c) => c.name === 'draw calls in the core view')?.ok).toBe(true);
  const table = valleyTable(run());
  expect(table).toContain('draw calls and triangles in the core view (Walk in Asan)');
  expect(table).toContain('GPU uploads per frame (p95 / max)');
});
