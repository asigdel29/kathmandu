import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  clampDist, clampPitch, DIORAMA_FOV_DEG, dioramaPosition, FollowCamera, MIN_CAMERA_ABOVE_GROUND_M, headingOfYaw, ISO_PITCH_DEG, PITCH_MAX_DEG, PITCH_MIN_DEG,
  SHAKE_DECAY_S, SHAKE_MAX_ANGLE_DEG, SHAKE_MAX_OFFSET_M, SPRING_LAG_S, springStep, topEdgeBelowHorizonDeg, yawOfHeading,
} from './FollowCamera.ts';
import { WALK_MIN_TILT_DEG, WALK_DEFAULT_DIST_M, WALK_DEFAULT_TILT_DEG, WALK_MAX_DIST_M, WALK_MIN_DIST_M } from './view.ts';
import type { Input } from '../input/Input.ts';

const still = (wheel = 0): Input => ({ lookDelta: { x: 0, y: 0 }, wheelDelta: wheel } as unknown as Input);

describe('chase camera (Walk, Drive, Sail, Fly)', () => {
  it('a fresh Walk start keeps the diorama default (36 m out, 46 deg down, fov 28); iso is the same camera at 54', () => {
    const cam = new THREE.PerspectiveCamera();
    const f = new FollowCamera(cam, 'follow');
    expect(cam.fov).toBe(DIORAMA_FOV_DEG);
    expect(DIORAMA_FOV_DEG).toBe(28);
    expect(f.pitch).toBe(46);
    expect(f.dist).toBe(36);
    expect(WALK_DEFAULT_TILT_DEG).toBe(38); // the hand-off from Explore starts 14 m behind at 38 deg
    expect(WALK_DEFAULT_DIST_M).toBe(14);
    const iso = new FollowCamera(new THREE.PerspectiveCamera(), 'iso');
    expect(iso.pitch).toBe(ISO_PITCH_DEG);
    expect(iso.camera.fov).toBe(28);
  });
  it('looks down at the pitch from the set distance', () => {
    const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 600);
    const f = new FollowCamera(cam, 'follow');
    f.pitch = WALK_DEFAULT_TILT_DEG; f.dist = WALK_DEFAULT_DIST_M;
    f.update(0, new THREE.Vector3(10, 0, 5), still());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    expect(Math.asin(-fwd.y) * 180 / Math.PI).toBeCloseTo(WALK_DEFAULT_TILT_DEG, 4);
    expect(cam.position.distanceTo(f.look)).toBeCloseTo(WALK_DEFAULT_DIST_M, 4);
  });
  it('tilts from WALK_MIN_TILT_DEG (10) to 60 deg and zooms 6-40 m; at the floor the top edge is just above the horizon, so rooftops meet the sky', () => {
    expect(PITCH_MIN_DEG).toBe(WALK_MIN_TILT_DEG); expect(WALK_MIN_TILT_DEG).toBe(10);
    expect(PITCH_MAX_DEG).toBe(60);
    expect(clampPitch(4)).toBe(WALK_MIN_TILT_DEG);
    expect(clampPitch(80)).toBe(60);
    for (let p = PITCH_MIN_DEG; p <= PITCH_MAX_DEG; p++) expect(topEdgeBelowHorizonDeg(p)).toBeGreaterThanOrEqual(-4.0001);
    expect(topEdgeBelowHorizonDeg(PITCH_MIN_DEG)).toBeCloseTo(-4, 6);
    expect(clampDist(1)).toBe(WALK_MIN_DIST_M);
    expect(clampDist(900)).toBe(WALK_MAX_DIST_M);
    const f = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    f.orbit(0, -1000);
    expect(f.pitch).toBe(PITCH_MIN_DEG);
    f.orbit(0, 1000);
    expect(f.pitch).toBe(PITCH_MAX_DEG);
    f.update(1 / 60, new THREE.Vector3(), still(100000));
    expect(f.dist).toBe(WALK_MAX_DIST_M);
    f.update(1 / 60, new THREE.Vector3(), still(-100000));
    expect(f.dist).toBe(WALK_MIN_DIST_M);
  });
  it('orbit turns the yaw; a heading and a yaw convert both ways', () => {
    const f = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    f.yaw = 0;
    f.orbit(0.5, 0);
    expect(f.yaw).toBeCloseTo(0.5, 8);
    for (const h of [0, 33.3, 90, 180, 271]) expect(headingOfYaw(yawOfHeading(h))).toBeCloseTo(h, 6);
    // yaw 0 puts the camera south of the target looking north: heading 0
    expect(headingOfYaw(0)).toBe(0);
    const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 600);
    const g = new FollowCamera(cam, 'follow');
    g.yaw = yawOfHeading(90);
    g.update(0, new THREE.Vector3(), still());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    expect(fwd.x).toBeGreaterThan(0.69); // heading 90 looks east (at 46 deg down the horizontal part is cos 46)
  });
  it('trails a steady walk by the spring lag (0.4 s)', () => {
    const x = new THREE.Vector3(), v = new THREE.Vector3(), goal = new THREE.Vector3();
    const speed = 2;
    for (let i = 0; i < 600; i++) { goal.x += speed / 60; springStep(x, v, goal, 1 / 60); }
    expect(Math.abs((goal.x - x.x) / speed - SPRING_LAG_S)).toBeLessThan(1 / 60); // within one frame of the lag
    expect(dioramaPosition(new THREE.Vector3(), 0, 46, 30).z).toBeGreaterThan(0);
  });
  it('drives with the same camera, swinging round behind the vehicle', () => {
    const f = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    f.setMode('drive');
    f.yaw = 0;
    for (let i = 0; i < 600; i++) f.update(1 / 60, new THREE.Vector3(), still(), undefined, Math.PI / 2);
    expect(Math.cos(f.yaw - (Math.PI / 2 + Math.PI))).toBeGreaterThan(0.99);
    expect(f.camera.fov).toBe(28);
  });
  it('sails like it drives, and flies in the same tilt range, and the horizon shows only from the floor up', () => {
    const s = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    s.setMode('sail'); s.yaw = 0;
    for (let i = 0; i < 600; i++) s.update(1 / 60, new THREE.Vector3(), still(), undefined, Math.PI / 2);
    expect(Math.cos(s.yaw - (Math.PI / 2 + Math.PI))).toBeGreaterThan(0.99);
    const f = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    f.setMode('fly');
    f.orbit(0, -1000);
    expect(f.pitch).toBe(PITCH_MIN_DEG);
    expect(topEdgeBelowHorizonDeg(PITCH_MIN_DEG)).toBeLessThan(0); // the frame's top edge reaches above the horizon
    f.orbit(0, 1000);
    expect(f.pitch).toBe(PITCH_MAX_DEG);
  });
});

describe('the chase camera above the ground', () => {
  it('is lifted to MIN_CAMERA_ABOVE_GROUND_M over a slope that would swallow it at the 10 deg floor', () => {
    const cam = new THREE.PerspectiveCamera();
    const f = new FollowCamera(cam, 'follow');
    f.pitch = PITCH_MIN_DEG; f.dist = 14; f.yaw = 0;
    f.groundAt = (_x, z) => (z > 0 ? 6 : 0); // the camera stands behind (+z) the hero on a rise
    f.update(0, new THREE.Vector3(0, 0, 0), still());
    expect(cam.position.y).toBeGreaterThanOrEqual(6 + MIN_CAMERA_ABOVE_GROUND_M - 1e-9);
    // flat ground under a camera that is already above it changes nothing
    const g = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    g.pitch = 38; g.dist = 14; g.groundAt = () => 0;
    const h = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    h.pitch = 38; h.dist = 14;
    g.update(0, new THREE.Vector3(), still()); h.update(0, new THREE.Vector3(), still());
    expect(g.camera.position.y).toBeCloseTo(h.camera.position.y, 9);
  });
});

describe('camera shake on a crash (trauma)', () => {
  const STEP = 1 / 60;
  const at = new THREE.Vector3(5, 0, -3);
  /** Two cameras on the same follow, one given trauma: what the shake alone does to the camera. */
  const pair = (seed = 7) => {
    const a = new FollowCamera(new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 600), 'follow');
    const b = new FollowCamera(new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 600), 'follow');
    a.shakeSeed = seed; b.shakeSeed = seed;
    a.update(0, at, still()); b.update(0, at, still());
    return { calm: a, shaken: b };
  };
  const step = (f: FollowCamera) => { f.update(STEP, at, still()); f.camera.updateMatrixWorld(true); };
  const angleDeg = (a: THREE.Camera, b: THREE.Camera) => (a.quaternion.angleTo(b.quaternion) * 180) / Math.PI;

  it('trauma 1 moves the camera by no more than the stated limits, and the offset is zero after 1 s', () => {
    const { calm, shaken } = pair();
    shaken.addTrauma(1);
    let most = 0, mostAngle = 0;
    for (let i = 0; i < 60; i++) {
      step(calm); step(shaken);
      const d = shaken.camera.position.distanceTo(calm.camera.position), ang = angleDeg(shaken.camera, calm.camera);
      most = Math.max(most, d); mostAngle = Math.max(mostAngle, ang);
      expect(d).toBeLessThanOrEqual(SHAKE_MAX_OFFSET_M + 1e-9);
      expect(ang).toBeLessThanOrEqual(SHAKE_MAX_ANGLE_DEG + 1e-6);
    }
    expect(most, 'it does shake').toBeGreaterThan(0.3 * SHAKE_MAX_OFFSET_M);
    expect(mostAngle).toBeGreaterThan(0.2 * SHAKE_MAX_ANGLE_DEG);
    expect(shaken.trauma).toBe(0);
    expect(shaken.camera.position.distanceTo(calm.camera.position)).toBe(0);
    expect(shaken.camera.quaternion.toArray()).toEqual(calm.camera.quaternion.toArray());
  });
  it('decays to zero in about half a second, and adds up to at most 1', () => {
    expect(SHAKE_DECAY_S).toBeGreaterThanOrEqual(0.4);
    expect(SHAKE_DECAY_S).toBeLessThanOrEqual(0.6);
    const { shaken } = pair();
    shaken.addTrauma(0.7); shaken.addTrauma(0.7);
    expect(shaken.trauma).toBe(1);
    for (let i = 0; i < Math.round(0.25 / STEP); i++) step(shaken);
    expect(shaken.trauma).toBeGreaterThan(0);
    expect(shaken.trauma).toBeLessThan(0.75);
    for (let i = 0; i < Math.round(0.3 / STEP); i++) step(shaken);
    expect(shaken.trauma).toBe(0);
  });
  it('with reduced motion (shakeScale 0) the camera matrix is the same with trauma 0 and trauma 1', () => {
    const { calm, shaken } = pair();
    calm.shakeScale = 0; shaken.shakeScale = 0;
    shaken.addTrauma(1);
    for (let i = 0; i < 40; i++) {
      step(calm); step(shaken);
      expect(shaken.camera.matrixWorld.equals(calm.camera.matrixWorld), `step ${i}`).toBe(true);
    }
  });
  it('the same seed and the same steps give the same offsets; another seed gives others', () => {
    const run = (seed: number) => {
      const { shaken } = pair(seed);
      shaken.addTrauma(1);
      const out: number[] = [];
      for (let i = 0; i < 30; i++) { step(shaken); out.push(...shaken.camera.position.toArray(), ...shaken.camera.quaternion.toArray()); }
      return out;
    };
    expect(run(7)).toEqual(run(7));
    expect(run(8)).not.toEqual(run(7));
  });
  it('does not move the look-at point the lens focuses on', () => {
    const { calm, shaken } = pair();
    shaken.addTrauma(1);
    for (let i = 0; i < 30; i++) {
      step(calm); step(shaken);
      expect(shaken.look.toArray()).toEqual(calm.look.toArray());
    }
  });
  it('a held world (dt 0) does not shake and does not use up the trauma', () => {
    const { calm, shaken } = pair();
    shaken.addTrauma(1);
    calm.update(0, at, still()); shaken.update(0, at, still());
    expect(shaken.trauma).toBe(1);
    expect(shaken.camera.position.toArray()).toEqual(calm.camera.position.toArray());
  });
});
