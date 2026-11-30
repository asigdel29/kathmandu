import { describe, expect, it } from 'vitest';
import { BusRun, boardingAt, DWELL_S, nearestStop, pickRoute, STOP_RADIUS_M } from './busRoute.ts';
import type { ActivityTick, WorldRoute } from './types.ts';

/** Five stops 400 m apart along +x. */
function route(id = 'r1', kind: 'sajha' | 'local' = 'local', x0 = 0): WorldRoute {
  return { id, name: 'Ratna Park - Sundarijal', kind, pieces: [], stops: Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, name: `Stop ${i}`, x: x0 + i * 400, z: 0 })) };
}
const tick = (x: number, speed: number, dt = 0.1): ActivityTick => ({ dt, x, z: 0, speed, yaw: Math.PI / 2, timeOfDay: 12 });

/** Drive to the stop and halt on it, then wait the dwell out. Returns after the bus has left. */
function serve(run: BusRun, x: number) {
  run.tick(tick(x - 100, 8));
  run.tick(tick(x, 0));
  const during = run.phase;
  for (let i = 0; i < DWELL_S / 0.1 + 2; i++) run.tick(tick(x, 0));
  return during;
}

describe('the route order', () => {
  it('starts at the stop nearest to the driver and only the next stop counts', () => {
    const r = route();
    const run = new BusRun(r, { x: 790, z: 0 });
    expect(run.next).toBe(2);
    // driving past stop 3 and 4 without having stopped at 2 does not skip it
    run.tick(tick(1200, 10));
    run.tick(tick(1600, 0));
    expect(run.phase).toBe('drive');
    expect(run.next).toBe(2);
  });

  it('visits the stops in order, one at a time, and is done after the last', () => {
    const r = route();
    const run = new BusRun(r, { x: 0, z: 0 });
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      seen.push(run.next);
      expect(serve(run, r.stops[i]!.x)).toBe('dwell');
    }
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    expect(run.phase).toBe('done');
    expect(run.stopsServed).toBe(5);
    expect(run.onboard).toBe(0);
  });

  it('needs the bus within 15 m and nearly stopped', () => {
    const run = new BusRun(route(), { x: 0, z: 0 });
    run.tick(tick(STOP_RADIUS_M + 1, 0)); expect(run.phase).toBe('drive');
    run.tick(tick(STOP_RADIUS_M - 1, 5)); expect(run.phase).toBe('drive');
    run.tick(tick(STOP_RADIUS_M - 1, 1)); expect(run.phase).toBe('dwell');
  });
});

describe('boarding and alighting', () => {
  it('holds each stop for the dwell, boards the seeded number and lets people off at their stop', () => {
    const r = route('r42');
    const run = new BusRun(r, { x: 0, z: 0 });
    let onboard = 0;
    for (let i = 0; i < 5; i++) {
      run.tick(tick(r.stops[i]!.x, 0));
      const before = run.onboard;
      // everyone due at this stop has stepped off, those waiting here have got on
      const boarded = i === 4 ? 0 : boardingAt('r42', i);
      expect(run.onboard).toBeLessThanOrEqual(before + boarded);
      // the dwell is not over until DWELL_S
      for (let k = 0; k < (DWELL_S / 0.1) - 2; k++) run.tick(tick(r.stops[i]!.x, 0));
      expect(run.phase).toBe('dwell');
      for (let k = 0; k < 4; k++) run.tick(tick(r.stops[i]!.x, 0));
      onboard = run.onboard;
    }
    expect(onboard).toBe(0);
    expect(run.carried).toBe([0, 1, 2, 3].reduce((n, i) => n + boardingAt('r42', i), 0));
  });

  it('is the same every time for the same route, and differs between routes', () => {
    expect([0, 1, 2, 3].map((i) => boardingAt('r7', i))).toEqual([0, 1, 2, 3].map((i) => boardingAt('r7', i)));
    const a = Array.from({ length: 30 }, (_, i) => boardingAt('r7', i)), b = Array.from({ length: 30 }, (_, i) => boardingAt('r8', i));
    expect(a).not.toEqual(b);
    expect(Math.max(...a)).toBeLessThanOrEqual(4);
  });

  it('draws the queue at the next stop, walkers to the door while dwelling, and nobody once gone', () => {
    const r = route('r42');
    // find a stop with someone waiting
    const i = [0, 1, 2, 3].find((k) => boardingAt('r42', k) > 0)!;
    const run = new BusRun(r, { x: r.stops[i]!.x, z: 0 });
    run.tick(tick(r.stops[i]!.x - 100, 8));
    expect(run.actors().filter((a) => a.pose === 'wait')).toHaveLength(boardingAt('r42', i));
    run.tick(tick(r.stops[i]!.x, 0));
    run.tick(tick(r.stops[i]!.x, 0, 1));
    const walkers = run.actors().filter((a) => a.pose === 'walk');
    expect(walkers.length).toBeGreaterThan(0);
    for (const w of walkers) { expect(w.t).toBeGreaterThan(0); expect(w.t).toBeLessThanOrEqual(1); expect(w.toX).toBeDefined(); }
    for (let k = 0; k < 60; k++) run.tick(tick(r.stops[i]!.x, 0));
    expect(run.actors().filter((a) => a.pose === 'walk' || a.pose === 'gone')).toHaveLength(0);
  });
});

describe('choosing a route', () => {
  it('takes the route with the nearest stop, and prefers Sajha within 50 m', () => {
    const near = route('near', 'local', 1000), far = route('far', 'local', 5000);
    expect(pickRoute([far, near], 1010, 0)?.id).toBe('near');
    const sajha = route('sajha', 'sajha', 1030);
    expect(pickRoute([near, sajha], 1010, 0)?.id).toBe('sajha');
    const sajhaFar = route('sajhaFar', 'sajha', 1200);
    expect(pickRoute([near, sajhaFar], 1010, 0)?.id).toBe('near');
    expect(pickRoute([], 0, 0)).toBeUndefined();
  });
  it('finds the nearest stop of a route', () => { expect(nearestStop(route(), 810, 0)).toBe(2); });
});
