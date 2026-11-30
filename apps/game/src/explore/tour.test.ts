import { describe, expect, it } from 'vitest';
import { EXPLORE_LIMITS } from '../camera/view.ts';
import type { Stop } from './landmarks.ts';
import { flySeconds, stopView, Tour, TOUR_DIST_M, TOUR_TILT_DEG, type TourEnv } from './tour.ts';
import { PHOTO_TILT_MAX_DEG, PHOTO_TILT_MIN_DEG } from './photo.ts';

const stop = (slug: string, x: number, z: number, tier: 'A' | 'B' | 'C' = 'B'): Stop => ({ slug, name: slug, nameNe: 'क', fact: 'fact', tier, x, z, tile: 'x14_y17', tour: true });
const order = [stop('a', 0, 0, 'A'), stop('b', 400, 0), stop('c', 400, 900, 'C')];
const env = (o: Partial<TourEnv> = {}): TourEnv => ({ flying: false, at: { x: 0, z: 0 }, ready: () => true, ...o });
const types = (ev: { type: string }[]) => ev.map((e) => e.type);

describe('stopView', () => {
  it('stands inside the lens range and frames bigger landmarks from farther', () => {
    for (let i = 0; i < 12; i++) {
      const v = stopView(order[i % 3]!, i);
      expect(v.tilt).toBe(TOUR_TILT_DEG);
      expect(v.tilt).toBeGreaterThanOrEqual(PHOTO_TILT_MIN_DEG);
      expect(v.tilt).toBeLessThanOrEqual(PHOTO_TILT_MAX_DEG);
      expect(v.dist).toBeGreaterThanOrEqual(EXPLORE_LIMITS.minDist);
      expect(v.heading).toBeGreaterThanOrEqual(0);
      expect(v.heading).toBeLessThan(360);
    }
    expect(TOUR_DIST_M.A).toBeGreaterThan(TOUR_DIST_M.B);
    expect(TOUR_DIST_M.B).toBeGreaterThan(TOUR_DIST_M.C);
    expect(stopView(order[0]!, 0)).toMatchObject({ x: 0, z: 0, dist: TOUR_DIST_M.A });
  });

  it('turns the heading from stop to stop', () => {
    expect(new Set([0, 1, 2, 3, 4].map((i) => stopView(order[0]!, i).heading)).size).toBeGreaterThan(3);
  });
});

describe('flySeconds', () => {
  it('is 0.9 to 1.8 s: a hop is quick, the far side of the valley still reads as a flight', () => {
    expect(flySeconds(0)).toBe(0.9);
    expect(flySeconds(2000)).toBeGreaterThan(flySeconds(100));
    expect(flySeconds(1e6)).toBe(1.8);
  });
});

describe('Tour', () => {
  it('starts at the stop nearest the point and asks for a fly there', () => {
    const t = new Tour(order, { dwellS: 2 });
    expect(t.active).toBe(false);
    expect(t.update(1, env())).toEqual([]);
    t.start(390, 20);
    expect(t.active).toBe(true);
    expect(t.stop!.slug).toBe('b');
    const [fly] = t.update(0.016, env({ at: { x: 0, z: 0 } }));
    expect(fly).toMatchObject({ type: 'fly', index: 1 });
    expect((fly as { view: { x: number }; seconds: number }).view.x).toBe(400);
    expect((fly as { seconds: number }).seconds).toBeCloseTo(flySeconds(400), 6);
    expect(t.phase).toBe('fly');
  });

  it('flies, waits for the tile, arrives, dwells, moves on, and ends after the last stop', () => {
    const t = new Tour(order, { dwellS: 2, waitMaxS: 5 });
    t.start(0, 0);
    expect(types(t.update(0.016, env()))).toEqual(['fly']);
    // the camera is still in its flight: nothing happens
    expect(t.update(0.5, env({ flying: true }))).toEqual([]);
    expect(t.phase).toBe('fly');
    // landed, but the tile is not in: the camera waits and the stop is not yet visited
    expect(t.update(0.5, env({ ready: () => false }))).toEqual([]);
    expect(t.phase).toBe('wait');
    expect(t.update(1, env({ ready: () => false }))).toEqual([]);
    expect(types(t.update(0.1, env()))).toEqual(['arrive']);
    expect(t.phase).toBe('dwell');
    expect(t.dwellLeft).toBeCloseTo(2, 6);
    expect(t.update(1.9, env())).toEqual([]);
    const ev = t.update(0.2, env());
    expect(types(ev)).toEqual(['fly']);
    expect(t.stop!.slug).toBe('b');
    // run the rest through
    const seen: string[] = [];
    for (let i = 0; i < 400 && t.active; i++) for (const e of t.update(0.1, env())) seen.push(e.type);
    expect(seen.at(-1)).toBe('end');
    expect(seen.filter((s) => s === 'arrive')).toHaveLength(2); // the first stop's arrival came before this loop
    expect(t.active).toBe(false);
  });

  it('dwells over an empty page no longer than waitMaxS', () => {
    const t = new Tour(order, { dwellS: 2, waitMaxS: 3 });
    t.start(0, 0);
    t.update(0.016, env());
    t.update(0.1, env({ ready: () => false }));
    expect(types(t.update(3, env({ ready: () => false })))).toEqual(['arrive']);
  });

  it('pause holds the dwell and resumes it where it was', () => {
    const t = new Tour(order, { dwellS: 2 });
    t.start(0, 0);
    t.update(0.016, env()); t.update(0.1, env()); t.update(0.1, env());
    expect(t.phase).toBe('dwell');
    t.update(1.5, env());
    t.togglePause();
    expect(t.update(10, env())).toEqual([]);
    expect(t.stop!.slug).toBe('a');
    t.togglePause();
    expect(types(t.update(0.6, env()))).toEqual(['fly']);
  });

  it('previous and next fly at once and wrap round', () => {
    const t = new Tour(order);
    t.start(0, 0);
    t.update(0.016, env());
    t.prev();
    expect(t.stop!.slug).toBe('c');
    expect(t.update(0.016, env())[0]).toMatchObject({ type: 'fly', index: 2 });
    t.next();
    expect(t.stop!.slug).toBe('a');
    t.next();
    expect(t.stop!.slug).toBe('b');
  });

  it('starting in the middle goes round the list and ends before the stop it began at', () => {
    const t = new Tour(order, { dwellS: 1 });
    t.start(400, 900); // c
    expect(t.stop!.slug).toBe('c');
    expect(t.position).toBe(0);
    const visited: string[] = [];
    for (let i = 0; i < 400 && t.active; i++) {
      for (const e of t.update(0.1, env())) if (e.type === 'arrive') visited.push(e.stop.slug);
    }
    expect(visited).toEqual(['c', 'a', 'b']);
    expect(t.active).toBe(false);
  });

  it('counts the run from the stop it began at, and previous from the first stop wraps to the last of the run', () => {
    const t = new Tour(order);
    t.start(400, 0); // b
    expect(t.position).toBe(0);
    t.next();
    expect(t.stop!.slug).toBe('c');
    expect(t.position).toBe(1);
    t.prev(); t.prev();
    expect(t.stop!.slug).toBe('a');
    expect(t.position).toBe(2);
  });

  it('startAt begins at a named stop; end reports once and goes idle', () => {
    const t = new Tour(order);
    expect(t.startAt('nope')).toBe(false);
    expect(t.startAt('c')).toBe(true);
    expect(t.stop!.slug).toBe('c');
    t.update(0.016, env());
    t.end();
    expect(t.active).toBe(false);
    expect(types(t.update(0.016, env()))).toEqual(['end']);
    expect(t.update(0.016, env())).toEqual([]);
    expect(t.stop).toBeUndefined();
  });

  it('an interrupt (the player took the camera) holds the tour where it is', () => {
    const t = new Tour(order, { dwellS: 1 });
    t.start(0, 0);
    t.update(0.016, env({ flying: false }));
    t.update(0.2, env({ flying: true }));
    t.interrupt();
    expect(t.paused).toBe(true);
    expect(t.update(20, env())).toEqual([]);
    expect(t.stop!.slug).toBe('a');
  });
});
