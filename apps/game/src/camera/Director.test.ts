import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Input } from '../input/Input.ts';
import { CameraDirector, HANDOFF_S, HASH_INTERVAL_MS, NORTH_S } from './Director.ts';
import type { Gestures } from './ExploreInput.ts';
import { FollowCamera, headingOfYaw } from './FollowCamera.ts';
import { exploreFovAt, formatHash, HOME_VIEW, MIN_TILT_DEG, parseHash, WALK_DEFAULT_DIST_M, WALK_DEFAULT_TILT_DEG, WALK_MIN_TILT_DEG } from './view.ts';

/** A keyboard that holds the keys it is given. */
function keys(...held: string[]): Input {
  const down = new Set(held), pressed = new Set<string>();
  return {
    isDown: (c: string) => down.has(c), wasPressed: (c: string) => pressed.has(c), consume: (c: string) => { pressed.delete(c); },
    lookDelta: { x: 0, y: 0 }, wheelDelta: 0, press: (c: string) => { pressed.add(c); },
  } as unknown as Input;
}
const none = (): Gestures => ({ turnDeg: 0, tiltDeg: 0, zoom: [] });
const setup = (ground = 0) => {
  const camera = new THREE.PerspectiveCamera();
  const follow = new FollowCamera(camera, 'follow');
  const d = new CameraDirector(camera, follow, { groundAt: () => ground });
  return { camera, follow, d };
};
const run = (d: CameraDirector, input: Input, seconds: number, g: () => Gestures = none) => { for (let t = 0; t < seconds - 1e-9; t += 1 / 60) d.update(1 / 60, input, g()); };

describe('the director in Explore', () => {
  it('opens on the home view and places the camera 1.2 km out, tilted and facing north', () => {
    const { d, camera } = setup();
    d.setView(HOME_VIEW);
    d.update(0, keys(), none());
    expect(d.mode).toBe('explore');
    expect(camera.position.distanceTo(new THREE.Vector3(HOME_VIEW.x, 0, HOME_VIEW.z))).toBeCloseTo(1200, 3);
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    expect(fwd.z).toBeLessThan(0); // looking north
    expect(Math.asin(-fwd.y) * 180 / Math.PI).toBeCloseTo(HOME_VIEW.tilt, 3);
  });
  it('WASD pans screen-relative: W goes where the camera looks, and faster the farther out it is', () => {
    const a = setup(), b = setup();
    a.d.setView({ ...HOME_VIEW, dist: 300, heading: 90 }); b.d.setView({ ...HOME_VIEW, dist: 3000, heading: 90 });
    run(a.d, keys('KeyW'), 1); run(b.d, keys('KeyW'), 1);
    expect(a.d.view.x - HOME_VIEW.x).toBeGreaterThan(100); // looking east: east
    expect(a.d.view.z).toBeCloseTo(HOME_VIEW.z, 3);
    expect((b.d.view.x - HOME_VIEW.x) / (a.d.view.x - HOME_VIEW.x)).toBeCloseTo(10, 0);
  });
  it('Q and E turn, R and F zoom, PageUp and PageDown tilt, all inside the limits', () => {
    const { d } = setup();
    d.setView({ ...HOME_VIEW, dist: 100, tilt: 60 });
    run(d, keys('KeyE'), 1);
    expect(d.view.heading).toBeGreaterThan(60);
    run(d, keys('KeyQ'), 2);
    expect(d.view.heading).toBeGreaterThan(200); // wrapped through north
    const h = d.view.dist;
    run(d, keys('KeyR'), 10);
    expect(d.view.dist).toBe(30);
    run(d, keys('KeyF'), 20);
    expect(d.view.dist).toBe(18000);
    expect(h).toBe(100);
    run(d, keys('PageUp'), 5);
    expect(d.view.tilt).toBe(MIN_TILT_DEG);
    run(d, keys('PageDown'), 10);
    expect(d.view.tilt).toBe(85);
  });
  it('a drag pans and, once lifted, a flick coasts on a moment', () => {
    const { d } = setup();
    d.setView({ ...HOME_VIEW, dist: 400 });
    const x0 = d.view.x;
    d.update(1 / 60, keys(), { ...none(), dragStart: { x: 0, y: 0 }, dragAt: { x: 0, y: 0 } });
    for (let i = 1; i <= 8; i++) d.update(1 / 60, keys(), { ...none(), dragAt: { x: -0.05 * i, y: 0 } }); // dragging left moves the world left: the camera goes east
    const moved = d.view.x - x0;
    expect(moved).toBeGreaterThan(5);
    d.update(1 / 60, keys(), { ...none(), dragEnd: true });
    run(d, keys(), 0.5);
    expect(d.view.x - x0).toBeGreaterThan(moved * 1.05);
    run(d, keys(), 3);
    const settled = d.view.x;
    run(d, keys(), 3);
    expect(d.view.x - settled).toBe(0); // it has come to rest
  });
  it('the wheel zooms toward the cursor', () => {
    const { d } = setup();
    d.setView({ ...HOME_VIEW, dist: 600 });
    d.update(0, keys(), { ...none(), zoom: [{ factor: 0.5, at: { x: 0.6, y: 0 } }] });
    expect(d.view.dist).toBeCloseTo(300, 3);
    expect(d.view.x).toBeGreaterThan(HOME_VIEW.x); // the point right of centre drew nearer to the middle
  });
  it('a double click flies to the point on a spring: halfway there fast, landed by 800 ms, a step closer', () => {
    const { d } = setup();
    d.setView({ ...HOME_VIEW, dist: 800 });
    d.update(0, keys(), { ...none(), dbl: { x: 0.5, y: 0.2 } });
    expect(d.flying).toBe(true);
    run(d, keys(), 0.2);
    expect(d.flying).toBe(true);
    const mid = d.view.dist;
    expect(mid).toBeLessThan(800); expect(mid).toBeGreaterThan(400);
    run(d, keys(), 0.7);
    expect(d.flying).toBe(false);
    expect(d.view.dist).toBeCloseTo(400, 3);
    expect(d.view.x).toBeGreaterThan(HOME_VIEW.x);
  });
  it('N faces north in 300 ms the short way, Home returns to the city in 800 ms', () => {
    const { d } = setup();
    d.setView({ ...HOME_VIEW, heading: 300, dist: 90 });
    const input = keys() as unknown as { press(c: string): void } & Input;
    input.press('KeyN');
    run(d, input, NORTH_S + 1 / 30);
    expect(d.flying).toBe(false);
    expect(d.view.heading).toBeCloseTo(0, 3);
    input.press('Home');
    run(d, input, 0.85);
    expect(d.flying).toBe(false);
    expect(d.view).toMatchObject({ x: HOME_VIEW.x, z: HOME_VIEW.z, dist: HOME_VIEW.dist });
  });
  it('writes the hash at most four times a second, only when the view changed', () => {
    const { d } = setup();
    d.setView({ ...HOME_VIEW, dist: 400 });
    let writes = 0, now = 1000;
    for (let i = 0; i < 120; i++) { // two seconds of panning
      d.update(1 / 60, keys('KeyW'), none()); now += 1000 / 60;
      if (d.hashToWrite(now)) writes++;
    }
    expect(writes).toBeLessThanOrEqual(Math.ceil(2000 / HASH_INTERVAL_MS) + 1);
    expect(writes).toBeGreaterThanOrEqual(6);
    now += 1000;
    d.hashToWrite(now);
    expect(d.hashToWrite(now + 1000)).toBeUndefined(); // nothing moved
  });
  it('a pasted link goes there, clamped to the limits', () => {
    const { d } = setup();
    d.setView(HOME_VIEW);
    expect(d.applyHash('#-6000,-400,99999,5.0,400.0')).toBe(true);
    run(d, keys(), 0.6);
    expect(d.view).toEqual({ x: -6000, z: -400, dist: 18000, tilt: 5, heading: 40 });
    expect(d.applyHash('#nonsense')).toBe(false);
  });
  it('lifts the tilt when the ground in front would swallow the camera', () => {
    const camera = new THREE.PerspectiveCamera();
    const follow = new FollowCamera(camera, 'follow');
    // a wall of ground 400 m up under the camera's side of the view
    const d = new CameraDirector(camera, follow, { groundAt: (x, z) => (z > HOME_VIEW.z + 20 ? 400 : 0) });
    d.setView({ ...HOME_VIEW, dist: 300, tilt: 30 });
    d.update(0, keys(), none());
    expect(d.view.tilt).toBeGreaterThan(30);
  });
});

describe('the hand-off between Explore and Walk', () => {
  it('Walk: a 600 ms move from the view to 14 m behind the hero at 38 deg, with the lens easing from sharp to macro; never a cut', () => {
    const { d, camera, follow } = setup();
    d.setView({ ...HOME_VIEW, dist: 900, tilt: 55, heading: 130 });
    d.update(0, keys(), none()); // the camera is placed where Explore left it
    const start = camera.position.clone();
    const hero = { x: HOME_VIEW.x, y: 0.9, z: HOME_VIEW.z };
    d.beginWalk(hero);
    expect(d.mode).toBe('walk'); expect(d.drives).toBe(true);
    let prev = camera.position.clone(), maxStep = 0, last = d.view.dist;
    for (let t = 0; t < HANDOFF_S; t += 1 / 60) {
      d.update(1 / 60, keys(), none());
      maxStep = Math.max(maxStep, camera.position.distanceTo(prev)); prev = camera.position.clone();
      expect(d.view.dist).toBeLessThanOrEqual(last + 1e-6); last = d.view.dist;
    }
    expect(d.drives).toBe(false);
    expect(d.view.dist).toBeCloseTo(WALK_DEFAULT_DIST_M, 6);
    expect(d.view.tilt).toBeCloseTo(WALK_DEFAULT_TILT_DEG, 6);
    expect(d.sharp).toBe(0); expect(d.fov).toBe(28);
    expect(maxStep).toBeLessThan(0.3 * start.distanceTo(camera.position)); // the first frame of the spring covers about a fifth of the move, never the lot
    // the chase camera takes over exactly where the move ended
    const end = camera.position.clone();
    follow.update(1 / 60, new THREE.Vector3(hero.x, hero.y, hero.z), keys(), undefined, 0);
    expect(camera.position.distanceTo(end)).toBeLessThan(0.6);
    expect(headingOfYaw(follow.yaw)).toBeCloseTo(130, 6);
  });
  it('Exit: back to Explore at the same spot and heading, at the distance and tilt it had, in 600 ms', () => {
    const { d, follow } = setup();
    d.setView({ ...HOME_VIEW, dist: 900, tilt: 55, heading: 130 });
    d.beginWalk({ x: HOME_VIEW.x, y: 0.9, z: HOME_VIEW.z });
    run(d, keys(), HANDOFF_S + 0.05);
    follow.update(1 / 60, new THREE.Vector3(HOME_VIEW.x + 12, 0.9, HOME_VIEW.z - 7), keys());
    follow.yaw = (-100 * Math.PI) / 180; // the player turned the view round to heading 100
    follow.snap(); follow.update(1 / 60, new THREE.Vector3(HOME_VIEW.x + 12, 0.9, HOME_VIEW.z - 7), keys());
    d.beginExplore();
    expect(d.mode).toBe('explore');
    run(d, keys(), HANDOFF_S + 0.05);
    expect(d.flying).toBe(false);
    expect(d.view.x).toBeCloseTo(HOME_VIEW.x + 12, 3); expect(d.view.z).toBeCloseTo(HOME_VIEW.z - 7, 3);
    expect(d.view.heading).toBeCloseTo(100, 3);
    expect(d.view.dist).toBeCloseTo(900, 3); expect(d.view.tilt).toBeCloseTo(55, 3);
    expect(d.sharp).toBe(1); expect(d.fov).toBe(40);
  });
  it('Walk keys: Q and E turn the chase camera (E only away from vehicles), PageUp and PageDown tilt it', () => {
    const { d, follow } = setup();
    d.setMode('walk');
    const yaw0 = follow.yaw, p0 = follow.pitch;
    expect(d.update(1 / 60, keys('KeyQ'), none(), { eTurns: true })).toBe(false); // the chase camera places itself
    run(d, keys('KeyE'), 0.5, none);
    const afterE = follow.yaw;
    d.update(1 / 60, keys('KeyE'), none(), { eTurns: false });
    expect(follow.yaw).toBe(afterE); // near a vehicle E is the door
    expect(yaw0).not.toBe(afterE);
    run(d, keys('PageDown'), 1);
    expect(follow.pitch).toBeGreaterThan(p0);
    run(d, keys('PageUp'), 3);
    expect(follow.pitch).toBe(WALK_MIN_TILT_DEG);
  });
  it('a hash written during Explore round-trips through the parser to the same view', () => {
    const { d } = setup();
    d.setView({ x: 3876, z: -2140, dist: 345, tilt: 30, heading: 73.5 });
    expect(formatHash(d.view)).toBe('#3876,-2140,345,30.0,73.5');
    expect(parseHash(formatHash(d.view))).toEqual(d.view);
  });
});
