import { describe, expect, it } from 'vitest';
import {
  basisOf, cameraPosition, clampView, dragTo, EXPLORE_FOV_DEG, EXPLORE_LIMITS, FlySpring, FLY_MAX_S, formatHash, groundPoint, HOME_VIEW, inertiaStep, MIN_CAMERA_HEIGHT_M,
  exploreFovAt, MIN_TILT_DEG, minTiltAt, WALK_MIN_TILT_DEG, walkFarAt, panBy, panSpeed, parseHash, shortestDeg, tiltBy, turnBy, WALK_LIMITS, WORLD_BOUNDS, wrapDeg, zoomAt, type View,
} from './view.ts';

const FOV = EXPLORE_FOV_DEG, ASPECT = 16 / 9;
const v0: View = { x: -6169, z: -463, dist: 600, tilt: 50, heading: 0 };

describe('clamps', () => {
  it('keeps the distance in 30 m .. 18 km and the tilt in MIN_TILT_DEG (3) .. 85 deg', () => {
    expect(MIN_TILT_DEG).toBe(3);
    expect(clampView({ ...v0, dist: 5 }).dist).toBe(30);
    expect(clampView({ ...v0, dist: 90000 }).dist).toBe(18000);
    expect(clampView({ ...v0, tilt: 2 }).tilt).toBe(3);
    expect(clampView({ ...v0, tilt: 120 }).tilt).toBe(85);
    expect(clampView({ ...v0, dist: 300, tilt: 45 })).toEqual({ ...v0, dist: 300, tilt: 45 });
  });
  it('wraps the heading into [0, 360) and keeps the target inside the tile grid', () => {
    expect(clampView({ ...v0, heading: -90 }).heading).toBe(270);
    expect(clampView({ ...v0, heading: 725 }).heading).toBe(5);
    const far = clampView({ ...v0, x: 1e7, z: -1e7 });
    expect(far.x).toBe(WORLD_BOUNDS.maxX);
    expect(far.z).toBe(WORLD_BOUNDS.minZ);
  });
  it('Walk tilts 10-60 deg and zooms 6-40 m', () => {
    expect(clampView({ ...v0, dist: 2, tilt: 80 }, WALK_LIMITS)).toMatchObject({ dist: 6, tilt: 60 });
    expect(clampView({ ...v0, dist: 400, tilt: 5 }, WALK_LIMITS).dist).toBe(40);
    expect(clampView({ ...v0, dist: 400, tilt: 5 }, WALK_LIMITS).tilt).toBeCloseTo(Math.asin(8 / 40) * 180 / Math.PI, 9); // at 40 m the 8 m clearance binds first
    expect(WALK_LIMITS.minTilt).toBe(10);
  });
  it('keeps the camera above the ground: the tilt floor rises when a lower floor would put it under MIN_CAMERA_HEIGHT_M', () => {
    // Explore reaches 3 deg, where a camera 30 m out is only 1.6 m up: the floor rises to put it 8 m up
    for (const d of [30, 100, 345, 1000, 18000]) expect(d * Math.sin(minTiltAt(d) * Math.PI / 180)).toBeGreaterThanOrEqual(Math.min(MIN_CAMERA_HEIGHT_M, d * 0.5) - 1e-9);
    expect(minTiltAt(1000)).toBe(MIN_TILT_DEG);
    expect(minTiltAt(345)).toBe(MIN_TILT_DEG); // 345 m at 3 deg is 18 m up
    expect(minTiltAt(30)).toBeCloseTo(Math.asin(8 / 30) * 180 / Math.PI, 9);
    expect(clampView({ ...v0, dist: 100, tilt: 3 }).tilt).toBeCloseTo(Math.asin(8 / 100) * 180 / Math.PI, 9);
    expect(clampView({ ...v0, dist: 345, tilt: 3 }).tilt).toBe(3);
    // the Walk floor is 10 deg and obeys the same height rule at short range
    expect(minTiltAt(14, WALK_MIN_TILT_DEG)).toBeCloseTo(Math.asin(8 / 14) * 180 / Math.PI, 9);
    expect(minTiltAt(100, WALK_MIN_TILT_DEG)).toBe(WALK_MIN_TILT_DEG);
  });
  it('opens the Explore lens at a low tilt so the horizon has room, and leaves 40 deg above 38 deg of tilt', () => {
    expect(exploreFovAt(60)).toBe(EXPLORE_FOV_DEG);
    expect(exploreFovAt(38)).toBe(EXPLORE_FOV_DEG);
    expect(exploreFovAt(20)).toBe(56);
    expect(exploreFovAt(3)).toBe(56);
    for (let t = 3; t < 60; t += 1) expect(exploreFovAt(t)).toBeGreaterThanOrEqual(exploreFovAt(t + 1) - 1e-9);
    // the top edge is above the horizon from 20 deg of tilt down (the owner's 20 deg view shows the skyline): 8 deg above it at 20, 25 at the floor
    expect(exploreFovAt(20) / 2 - 20).toBeCloseTo(8, 6);
    expect(exploreFovAt(3) / 2 - 3).toBeCloseTo(25, 6);
  });
  it('the Walk far plane opens from 600 m to 3 km as the pitch drops', () => {
    expect(walkFarAt(45)).toBe(600);
    expect(walkFarAt(30)).toBe(600);
    expect(walkFarAt(12)).toBe(3000);
    expect(walkFarAt(10)).toBe(3000);
    expect(walkFarAt(21)).toBeGreaterThan(600); expect(walkFarAt(21)).toBeLessThan(3000);
  });
});

describe('the URL hash', () => {
  it('formats metres as integers and degrees to one decimal', () => {
    expect(formatHash({ x: 3876.4, z: -2139.6, dist: 345.2, tilt: 30, heading: 73.5 })).toBe('#3876,-2140,345,30.0,73.5');
    expect(formatHash({ ...v0, heading: -90 })).toBe('#-6169,-463,600,50.0,270.0');
  });
  it('parses what it formats, and the card example', () => {
    expect(parseHash('#3876,-2140,345,30.0,73.5')).toEqual({ x: 3876, z: -2140, dist: 345, tilt: 30, heading: 73.5 });
    for (const v of [v0, HOME_VIEW, { x: -12, z: 8, dist: 18000, tilt: 85, heading: 359.9 }]) expect(parseHash(formatHash(v))).toEqual({ ...v, heading: wrapDeg(v.heading) });
  });
  it('rejects anything that is not a camera hash', () => {
    for (const h of ['', '#', '#about', '#1,2,3', '#1,2,3,4,5,6', '#a,b,c,d,e', '#1,2,-3,4,5']) expect(parseHash(h), h).toBeUndefined();
  });
  it('a link outside the limits is clamped when it is opened, not rejected', () => {
    const v = parseHash('#-6169,-463,99999,5.0,400.0')!;
    expect(clampView(v)).toEqual({ x: -6169, z: -463, dist: 18000, tilt: 5, heading: 40 });
  });
});

describe('rays to the ground', () => {
  it('the screen centre is the view target, at any tilt and heading', () => {
    for (const [tilt, heading] of [[30, 0], [50, 73.5], [85, 200]] as const) {
      const p = groundPoint({ ...v0, tilt, heading }, FOV, ASPECT, 0, 0)!;
      expect(p.x).toBeCloseTo(v0.x, 6); expect(p.z).toBeCloseTo(v0.z, 6);
    }
  });
  it('up on the screen is forward: looking north (heading 0), the top of the frame is north (more negative z)', () => {
    const p = groundPoint(v0, FOV, ASPECT, 0, 0.8)!, q = groundPoint(v0, FOV, ASPECT, 0.8, 0)!;
    expect(p.z).toBeLessThan(v0.z); expect(p.x).toBeCloseTo(v0.x, 6);
    expect(q.x).toBeGreaterThan(v0.x); // right is east
    const e = groundPoint({ ...v0, heading: 90 }, FOV, ASPECT, 0, 0.8)!;
    expect(e.x).toBeGreaterThan(v0.x); // looking east, the top is east
  });
  it('a ray above the horizon has no ground point', () => {
    expect(groundPoint({ ...v0, tilt: 10 }, FOV, ASPECT, 0, 1)).toBeUndefined();
  });
  it('the camera sits behind and above the target', () => {
    const p = cameraPosition({ ...v0, tilt: 30, dist: 100, heading: 0 });
    expect(p.y).toBeCloseTo(50, 6);
    expect(p.z - v0.z).toBeCloseTo(100 * Math.cos(Math.PI / 6), 6); // south of the target when looking north
    const b = basisOf({ ...v0, heading: 90 });
    expect(b.fx).toBeCloseTo(1, 9); expect(b.rz).toBeCloseTo(1, 9);
  });
});

describe('pan, zoom, turn, tilt', () => {
  it('drag keeps the ground point you grabbed under the pointer', () => {
    const grab = groundPoint(v0, FOV, ASPECT, 0.3, -0.2)!;
    const moved = dragTo(v0, grab, FOV, ASPECT, 0.1, 0.25);
    const under = groundPoint(moved, FOV, ASPECT, 0.1, 0.25)!;
    expect(under.x).toBeCloseTo(grab.x, 4); expect(under.z).toBeCloseTo(grab.z, 4);
    expect(moved.x).not.toBe(v0.x);
  });
  it('panning is screen-relative and its speed scales with the distance', () => {
    expect(panSpeed(18000)).toBeCloseTo(panSpeed(600) * 30, 6);
    const east = panBy({ ...v0, heading: 90 }, 0, 100); // forward while looking east
    expect(east.x - v0.x).toBeCloseTo(100, 6); expect(east.z).toBeCloseTo(v0.z, 6);
    const right = panBy({ ...v0, heading: 90 }, 100, 0); // right while looking east is south (+z)
    expect(right.z - v0.z).toBeCloseTo(100, 6);
  });
  it('zooms toward the cursor: the ground under it stays put, the distance changes by the factor and stops at the limits', () => {
    const at = { x: 0.5, y: -0.3 };
    const before = groundPoint(v0, FOV, ASPECT, at.x, at.y)!;
    const z = zoomAt(v0, 0.5, FOV, ASPECT, at.x, at.y);
    expect(z.dist).toBeCloseTo(300, 6);
    const after = groundPoint(z, FOV, ASPECT, at.x, at.y)!;
    expect(after.x).toBeCloseTo(before.x, 4); expect(after.z).toBeCloseTo(before.z, 4);
    expect(zoomAt(v0, 1e-6, FOV, ASPECT, 0, 0).dist).toBe(30);
    expect(zoomAt(v0, 1e6, FOV, ASPECT, 0, 0).dist).toBe(18000);
    expect(zoomAt({ ...v0, dist: 30 }, 0.5, FOV, ASPECT, 0.5, 0.5).dist).toBe(30);
  });
  it('turns about the target and tilts within the limits', () => {
    expect(turnBy(v0, -30).heading).toBe(330);
    expect(turnBy(v0, 400).heading).toBe(40);
    expect(tiltBy(v0, -100).tilt).toBe(3);
    expect(tiltBy(v0, 100).tilt).toBe(85);
    expect(EXPLORE_LIMITS.maxTilt).toBe(85);
  });
  it('the shorter way round between two headings', () => {
    expect(shortestDeg(350, 10)).toBe(20);
    expect(shortestDeg(10, 350)).toBe(-20);
    expect(shortestDeg(0, 180)).toBe(-180);
  });
});

describe('inertia', () => {
  it('a flick coasts on and stops: the distance is velocity times the time constant, the speed decays, and it ends below 0.5 m/s', () => {
    let vx = 100, vz = 0, x = 0, steps = 0;
    while ((vx !== 0 || vz !== 0) && steps < 1000) { const s = inertiaStep(vx, vz, 1 / 60); x += s.dx; vx = s.vx; vz = s.vz; steps++; }
    expect(vx).toBe(0);
    expect(steps).toBeLessThan(160); // under ~2.6 s
    expect(x).toBeGreaterThan(15); expect(x).toBeLessThan(25); // about 100 m/s x 0.22 s
  });
  it('frame rate does not change how far a flick goes', () => {
    const run = (dt: number) => { let vx = 80, x = 0; for (let t = 0; t < 2; t += dt) { const s = inertiaStep(vx, 0, dt); x += s.dx; vx = s.vx; } return x; };
    expect(Math.abs(run(1 / 30) - run(1 / 144))).toBeLessThan(0.3);
  });
});

describe('the fly-to spring', () => {
  const a: View = { x: 0, z: 0, dist: 1000, tilt: 40, heading: 350 }, b: View = { x: 500, z: -300, dist: 250, tilt: 60, heading: 20 };
  const f = new FlySpring(a, b);
  it('settles within 800 ms and is exactly at the target then', () => {
    expect(f.duration).toBeLessThanOrEqual(FLY_MAX_S);
    expect(f.progress(0)).toBe(0);
    expect(f.progress(FLY_MAX_S)).toBe(1);
    expect(f.at(FLY_MAX_S)).toEqual({ ...b, heading: 20 });
    expect(f.done(0.79)).toBe(false); expect(f.done(0.8)).toBe(true);
    expect(1 - f.progress(f.duration - 1e-6)).toBeLessThan(0.005); // no snap at the end
  });
  it('never overshoots and moves fast at first (a spring, not a linear glide)', () => {
    let last = 0;
    for (let t = 0; t <= f.duration; t += 0.01) { const p = f.progress(t); expect(p).toBeGreaterThanOrEqual(last); expect(p).toBeLessThanOrEqual(1); last = p; }
    expect(f.progress(0.2)).toBeGreaterThan(0.5);
    expect(f.progress(0.1) - f.progress(0)).toBeGreaterThan(f.progress(0.7) - f.progress(0.6));
  });
  it('zooms on a log scale and turns the short way (350 to 20 goes through north)', () => {
    const mid = f.at(f.duration * 0.3), s = f.progress(f.duration * 0.3);
    expect(mid.dist).toBeCloseTo(1000 * Math.pow(0.25, s), 6);
    expect(mid.heading === 0 || mid.heading > 350 || mid.heading < 20).toBe(true);
    expect(f.at(0.05).heading).toBeGreaterThan(350);
  });
  it('a 300 ms spring (face north) and a 600 ms spring (the Walk hand-off) settle on their own clocks', () => {
    const n = new FlySpring(a, { ...a, heading: 360 }, 0.3), w = new FlySpring(a, b, 0.6);
    expect(n.done(0.3)).toBe(true); expect(n.done(0.29)).toBe(false);
    expect(w.progress(0.6)).toBe(1);
    expect(w.progress(0.3)).toBeGreaterThan(f.progress(0.3) * 0.95);
  });
});

it('wrapDeg leaves a heading inside [0, 360) exactly as it is (a hash round-trips bit for bit)', () => {
  for (const h of [0, 64.2, 73.5, 359.9, 0.1]) expect(wrapDeg(h)).toBe(h);
  expect(wrapDeg(360)).toBe(0); expect(wrapDeg(-0.1)).toBeCloseTo(359.9, 9);
});
