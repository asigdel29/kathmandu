import { expect, it } from 'vitest';
import { between, inputFields, mainFields, quantiles } from './latencyStats.ts';

it('reads the median, p95, p99 and the largest of a set of times', () => {
  const q = quantiles(Array.from({ length: 200 }, (_, i) => (i + 1) / 10));
  expect(q).toEqual({ P50: 10, P95: 19, P99: 19.8, Max: 20 });
  expect(quantiles([])).toEqual({ P50: 0, P95: 0, P99: 0, Max: 0 });
});

it('keeps the samples inside a span', () => {
  expect(between({ t: [1, 5, 9], v: [10, 50, 90] }, { from: 4, to: 9 })).toEqual([50, 90]);
});

it('cuts the frame times into the Explore, Walk and streaming windows', () => {
  const frame = { t: [100, 200, 300, 400, 500], v: [1, 2, 3, 4, 50] };
  const f = mainFields(frame, { Explore: { from: 100, to: 200 }, Walk: { from: 300, to: 500 }, Stream: { from: 0, to: 100 } });
  expect(f.mainExploreMax).toBe(2);
  expect(f.mainWalkMax).toBe(50);
  expect(f.mainWalkP50).toBe(4);
  expect(f.mainStreamP95).toBe(1);
});

it('names the input times by kind and drops those before the first frame', () => {
  const none = { t: [], v: [] };
  const f = inputFields({ key: { t: [5, 50, 60], v: [9, 0.2, 0.4] }, drag: none, wheel: { t: [70], v: [30] }, keyRun: { t: [50, 60], v: [0.05, 0.1] }, dragRun: none, wheelRun: { t: [70], v: [0.02] } }, 10);
  expect(f.inputKeyMax).toBe(0.4);
  expect(f.inputKeyP50).toBe(0.2);
  expect(f.inputDragMax).toBe(0);
  expect(f.inputWheelP95).toBe(30); // the browser's wait
  expect(f.handlerWheelP95).toBe(0.02); // the handler alone
  expect(f.handlerKeyMax).toBe(0.1);
});
