import { expect, it } from 'vitest';
import { Latency, percentile, Ring } from './latency.ts';

it('keeps the newest records of a full ring, oldest first', () => {
  const r = new Ring();
  for (let i = 0; i < 9000; i++) r.push(i, i * 2);
  const { t, v } = r.read();
  expect(t.length).toBe(8192);
  expect(t[0]).toBe(9000 - 8192);
  expect(v[v.length - 1]).toBe(8999 * 2);
});

it('times an input from the event stamp to the end of the handler', () => {
  const l = new Latency();
  l.input('drag', performance.now() - 3, performance.now());
  const { v } = l.drag.read();
  expect(v.length).toBe(1);
  expect(v[0]).toBeGreaterThanOrEqual(3);
  expect(l.dragRun.read().v[0]).toBeLessThan(3); // the handler's own time, not the wait before it
  expect(l.key.count).toBe(0);
});

it('reads a percentile by nearest rank', () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  expect(percentile(xs, 50)).toBe(50);
  expect(percentile(xs, 95)).toBe(95);
  expect(percentile(xs, 100)).toBe(100);
  expect(percentile([], 95)).toBe(0);
});

it('counts the draw submissions of each animation callback, so a callback that queued a second frame shows', () => {
  const l = new Latency();
  l.callbackStart(); l.submits++; l.callbackEnd();
  l.callbackStart(); l.callbackEnd(); // a held screen draws nothing
  expect(l.callbacks).toBe(2);
  expect(l.submits).toBe(1);
  expect(l.maxSubmits).toBe(1);
  l.callbackStart(); l.submits += 2; l.callbackEnd();
  expect(l.maxSubmits).toBe(2);
});
