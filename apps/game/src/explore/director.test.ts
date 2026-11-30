import { describe, expect, it } from 'vitest';
import { PITCH_MAX_DEG, PITCH_MIN_DEG } from '../camera/FollowCamera.ts';
import { clampPhoto, cubicBezier, framing, MOVE_EASE, PHOTO_DIST_MAX_M, PHOTO_DIST_MIN_M, PHOTO_ROAM_M, stepPhoto, swoopDuration, swoopPose, Tour, type Pose, type PhotoPose } from './director.ts';
import type { Stop } from './landmarks.ts';

const stop = (slug: string, x: number, z: number, tier: 'A' | 'B' | 'C' = 'B'): Stop => ({ slug, name: slug, nameNe: 'क', fact: 'fact', tier, x, z, tile: 'x14_y17', tour: true });
const order = [stop('a', 0, 0), stop('b', 400, 0), stop('c', 400, 900)];
const here: Pose = { x: 0, z: 0, dist: 36, pitch: 46 };
const ready = () => true;

describe('cubicBezier', () => {
  it('is the CSS curve: 0 at 0, 1 at 1, ease-out starts fast and ease-in-out is symmetric', () => {
    const out = cubicBezier(0.23, 1, 0.32, 1);
    expect(out(0)).toBe(0); expect(out(1)).toBe(1);
    expect(out(0.1)).toBeGreaterThan(0.3);
    expect(MOVE_EASE(0.5)).toBeGreaterThan(0.4);
    expect(MOVE_EASE(0.5)).toBeLessThan(0.7);
    expect(MOVE_EASE(0.25)).toBeLessThan(0.25);
  });
});

describe('swoop', () => {
  it('starts at the start pose, ends at the target and lifts the camera in between', () => {
    const to: Pose = { x: 800, z: 0, dist: 40, pitch: 50 };
    expect(swoopPose(here, to, 0)).toEqual(here);
    expect(swoopPose(here, to, 1)).toEqual(to);
    const mid = swoopPose(here, to, 0.5);
    expect(mid.dist).toBeGreaterThan(40);
    expect(mid.x).toBeCloseTo(MOVE_EASE(0.5) * 800, 6);
  });

  it('never leaves the lens limits, whatever the endpoints', () => {
    const to: Pose = { x: 5000, z: 5000, dist: 40, pitch: 80 };
    for (let u = 0; u <= 1; u += 0.05) {
      const p = swoopPose({ ...here, pitch: 10 }, to, u);
      expect(p.pitch).toBeGreaterThanOrEqual(PITCH_MIN_DEG);
      expect(p.pitch).toBeLessThanOrEqual(PITCH_MAX_DEG);
    }
  });

  it('takes longer for a longer way, between 1.2 and 3.4 s', () => {
    expect(swoopDuration(0)).toBe(1.2);
    expect(swoopDuration(900)).toBeGreaterThan(swoopDuration(100));
    expect(swoopDuration(1e6)).toBe(3.4);
  });
});

describe('Tour', () => {
  it('starts at the stop nearest the player and flies there', () => {
    const t = new Tour(order, { dwellS: 2 });
    expect(t.active).toBe(false);
    expect(t.update(1, ready)).toBeUndefined();
    t.start(390, 20, here);
    expect(t.active).toBe(true);
    expect(t.stop!.slug).toBe('b');
    expect(t.phase).toBe('swoop');
  });

  it('swoops, waits for the tile, dwells, then moves on and ends after the last stop', () => {
    const t = new Tour(order, { dwellS: 2 });
    t.start(0, 0, here);
    let loaded = false;
    const log: string[] = [];
    for (let i = 0; i < 4000 && t.active; i++) {
      t.update(0.05, () => loaded);
      if (t.phase === 'wait' && !loaded) { loaded = true; log.push(`wait ${t.stop!.slug}`); }
      if (t.phase === 'dwell') loaded = false;
      if (log[log.length - 1] !== `${t.phase} ${t.stop?.slug}`) log.push(`${t.phase} ${t.stop?.slug}`);
    }
    expect(t.active).toBe(false);
    expect(log.filter((l) => l.startsWith('dwell')).map((l) => l.split(' ')[1])).toEqual(['a', 'b', 'c']);
  });

  it('does not dwell over an empty page, but gives up waiting after the limit', () => {
    const t = new Tour(order, { dwellS: 2, waitMaxS: 3 });
    t.start(0, 0, here);
    // the swoop takes 1.2 s from where the camera already is; then the page is waited for, at most 3 s
    for (let i = 0; i < 60; i++) t.update(0.05, () => false);
    expect(t.phase).toBe('wait');
    for (let i = 0; i < 100; i++) t.update(0.05, () => false);
    expect(t.phase).toBe('dwell');
  });

  it('pauses the dwell, and next and previous retarget from where the camera is', () => {
    const t = new Tour(order, { dwellS: 2 });
    t.start(0, 0, here);
    for (let i = 0; i < 30; i++) t.update(0.05, ready); // 1.5 s: the swoop is over and the dwell has begun
    for (let i = 0; i < 400; i++) t.update(0.05, ready);
    expect(t.stop!.slug).toBe('a');
    expect(t.phase).toBe('dwell');
    t.next();
    expect(t.stop!.slug).toBe('b');
    expect(t.phase).toBe('swoop');
    const mid = t.update(0.4, ready)!;
    expect(mid.x).toBeGreaterThan(0);
    t.prev();
    expect(t.stop!.slug).toBe('a');
    t.prev();
    expect(t.stop!.slug).toBe('c');
    t.end();
    expect(t.active).toBe(false);
    expect(t.stop).toBeUndefined();
  });

  it('frames a big landmark from farther back', () => {
    expect(framing({ tier: 'A' }).dist).toBeGreaterThan(framing({ tier: 'C' }).dist);
  });
});

describe('Photo mode camera', () => {
  const p: PhotoPose = { x: 0, z: 0, dist: 36, pitch: 46, yaw: 0 };
  const idle = { forward: 0, right: 0, dragX: 0, dragY: 0, wheel: 0 };

  it('keeps pitch within 40-54 and the distance within its range', () => {
    expect(stepPhoto(p, { ...idle, dragY: 1000 }, 0.016, p).pitch).toBe(PITCH_MAX_DEG);
    expect(stepPhoto(p, { ...idle, dragY: -1000 }, 0.016, p).pitch).toBe(PITCH_MIN_DEG);
    expect(stepPhoto(p, { ...idle, wheel: 1e5 }, 0.016, p).dist).toBe(PHOTO_DIST_MAX_M);
    expect(stepPhoto(p, { ...idle, wheel: -1e5 }, 0.016, p).dist).toBe(PHOTO_DIST_MIN_M);
  });

  it('pans away from the camera when going forward and sideways when going right', () => {
    const f = stepPhoto(p, { ...idle, forward: 1 }, 1, p);
    expect(f.z).toBeLessThan(0); // yaw 0: the camera sits at +z and looks toward -z
    expect(Math.abs(f.x)).toBeLessThan(1e-9);
    const r = stepPhoto(p, { ...idle, right: 1 }, 1, p);
    expect(r.x).toBeGreaterThan(0);
  });

  it('turns with a drag and stays within the roaming radius', () => {
    expect(stepPhoto(p, { ...idle, dragX: 100 }, 0.016, p).yaw).toBeLessThan(0);
    const far = clampPhoto({ ...p, x: 5000, z: 0 }, { x: 0, z: 0 });
    expect(Math.hypot(far.x, far.z)).toBeCloseTo(PHOTO_ROAM_M, 6);
  });

  it('pans faster when farther out, the same ground per screen', () => {
    const near = stepPhoto({ ...p, dist: 20 }, { ...idle, forward: 1 }, 1, p), far = stepPhoto({ ...p, dist: 60 }, { ...idle, forward: 1 }, 1, p);
    expect(Math.abs(far.z)).toBeGreaterThan(Math.abs(near.z));
  });
});
