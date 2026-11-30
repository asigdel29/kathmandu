import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  clampPitch, DIORAMA_DIST_M, DIORAMA_FOV_DEG, dioramaPosition, FAR_M, FollowCamera, ISO_PITCH_DEG, PITCH_DEFAULT_DEG, PITCH_MAX_DEG, PITCH_MIN_DEG,
  FLY_PITCH_MIN_DEG, SPRING_LAG_S, springStep, topEdgeBelowHorizonDeg,
} from './FollowCamera.ts';
import type { Input } from '../input/Input.ts';

const still = (wheel = 0): Input => ({ lookDelta: { x: 0, y: 0 }, wheelDelta: wheel } as unknown as Input);

describe('diorama camera', () => {
  it('follow is the default diorama lens: fov 28, pitch 46; iso is the same camera at pitch 54', () => {
    const cam = new THREE.PerspectiveCamera();
    const f = new FollowCamera(cam, 'follow');
    expect(cam.fov).toBe(DIORAMA_FOV_DEG);
    expect(DIORAMA_FOV_DEG).toBe(28);
    expect(f.pitch).toBe(PITCH_DEFAULT_DEG);
    expect(PITCH_DEFAULT_DEG).toBe(46);
    const iso = new FollowCamera(new THREE.PerspectiveCamera(), 'iso');
    expect(iso.pitch).toBe(ISO_PITCH_DEG);
    expect(iso.camera.fov).toBe(28);
  });
  it('looks down at the pitch from the set distance', () => {
    const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 600);
    const f = new FollowCamera(cam, 'follow');
    f.update(0, new THREE.Vector3(10, 0, 5), still());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    expect(Math.asin(-fwd.y) * 180 / Math.PI).toBeCloseTo(46, 4);
    expect(cam.position.distanceTo(f.look)).toBeCloseTo(DIORAMA_DIST_M, 4);
  });
  it('never shows the sky: the top edge stays below the horizon at every zoom, and the wheel is clamped to 40-54', () => {
    for (let p = PITCH_MIN_DEG; p <= PITCH_MAX_DEG; p++) expect(topEdgeBelowHorizonDeg(p)).toBeGreaterThan(20);
    expect(clampPitch(10)).toBe(40);
    expect(clampPitch(80)).toBe(54);
    const f = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    f.update(0, new THREE.Vector3(), still(-100000));
    expect(f.pitch).toBe(PITCH_MIN_DEG);
    f.update(1 / 60, new THREE.Vector3(), still(100000));
    expect(f.pitch).toBe(PITCH_MAX_DEG);
    // the farthest point the steepest-up ray can reach on flat ground is well inside the far plane
    const h = DIORAMA_DIST_M * Math.sin(PITCH_MIN_DEG * Math.PI / 180);
    expect(h / Math.sin(topEdgeBelowHorizonDeg(PITCH_MIN_DEG) * Math.PI / 180)).toBeLessThan(FAR_M / 4);
  });
  it('frames the 1.7 m hero at 6-10 % of the frame height (spec LENS line)', () => {
    const frameH = 2 * DIORAMA_DIST_M * Math.tan((DIORAMA_FOV_DEG / 2) * Math.PI / 180);
    expect(1.7 / frameH).toBeGreaterThanOrEqual(0.06);
    expect(1.7 / frameH).toBeLessThanOrEqual(0.10);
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
  it('sails like it drives, and flies with the pitch open down to 35 degrees but never a horizon', () => {
    const s = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    s.setMode('sail'); s.yaw = 0;
    for (let i = 0; i < 600; i++) s.update(1 / 60, new THREE.Vector3(), still(), undefined, Math.PI / 2);
    expect(Math.cos(s.yaw - (Math.PI / 2 + Math.PI))).toBeGreaterThan(0.99);
    expect(s.update).toBeDefined();
    s.update(1 / 60, new THREE.Vector3(), still(-100000));
    expect(s.pitch).toBe(PITCH_MIN_DEG); // a boat keeps the walking range

    const f = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    f.setMode('fly');
    f.update(1 / 60, new THREE.Vector3(), still(-100000));
    expect(f.pitch).toBe(FLY_PITCH_MIN_DEG);
    expect(FLY_PITCH_MIN_DEG).toBe(35);
    expect(topEdgeBelowHorizonDeg(FLY_PITCH_MIN_DEG)).toBeGreaterThan(15); // the frame's top edge is well below the horizon
    f.update(1 / 60, new THREE.Vector3(), still(100000));
    expect(f.pitch).toBe(PITCH_MAX_DEG);
    f.pitch = 36;
    f.setMode('foot'); // back on foot the walking range returns
    expect(f.pitch).toBe(PITCH_MIN_DEG);
  });
});
