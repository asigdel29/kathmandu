import { expect, it } from 'vitest';
import { perFrameCosts, type CpuProfile } from './cpuTop.ts';

// root -> frame -> (draw, update); samples every 1 ms from t = 1000 us on the profiler's clock
const profile: CpuProfile = {
  startTime: 0,
  nodes: [
    { id: 1, callFrame: { functionName: '(root)', url: '', lineNumber: 0 }, children: [2, 5] },
    { id: 2, callFrame: { functionName: 'frame', url: 'a.js', lineNumber: 1 }, children: [3, 4] },
    { id: 3, callFrame: { functionName: 'draw', url: 'a.js', lineNumber: 2 } },
    { id: 4, callFrame: { functionName: 'update', url: 'a.js', lineNumber: 3 } },
    { id: 5, callFrame: { functionName: '(idle)', url: '', lineNumber: 0 } },
  ],
  samples: [3, 3, 3, 4, 5, 5, 3],
  timeDeltas: [1000, 1000, 1000, 1000, 1000, 1000, 1000],
};

it('gives the cost of a frame by function, idle left out, per frame of the span', () => {
  // the span covers the samples at 1..7 ms (page clock = profiler clock here); two frames drew in it
  const c = perFrameCosts(profile, 0, { from: 0, to: 8 }, 2);
  expect(c.self[0]).toEqual(['draw a.js:2', 2]);
  expect(c.self[1]).toEqual(['update a.js:3', 0.5]);
  expect(c.busyMsPerFrame).toBe(2.5);
  expect(c.total.find(([k]) => k === 'frame a.js:1')![1]).toBe(2.5);
  expect(c.total.some(([k]) => k.startsWith('(idle)'))).toBe(false);
});

it('counts only the samples inside the span', () => {
  expect(perFrameCosts(profile, 0, { from: 0, to: 3 }, 1).busyMsPerFrame).toBe(2);
});
