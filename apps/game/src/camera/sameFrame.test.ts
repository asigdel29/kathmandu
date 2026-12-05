import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Input } from '../input/Input.ts';
import { CameraDirector } from './Director.ts';
import type { Gestures } from './ExploreInput.ts';
import { FollowCamera, SPRING_LAG_S } from './FollowCamera.ts';
import { HOME_VIEW } from './view.ts';

/** A player's input lands in the frame it arrives in: the camera moves in the same update that reads it, with no smoothing between. */
const keys = (...held: string[]): Input => {
  const down = new Set(held);
  return { isDown: (c: string) => down.has(c), wasPressed: () => false, consume: () => {}, lookDelta: { x: 0, y: 0 }, wheelDelta: 0 } as unknown as Input;
};
const none = (): Gestures => ({ turnDeg: 0, tiltDeg: 0, zoom: [] });
const explore = () => {
  const camera = new THREE.PerspectiveCamera();
  const d = new CameraDirector(camera, new FollowCamera(camera, 'follow'), { groundAt: () => 0 });
  d.setView({ ...HOME_VIEW, dist: 300 });
  d.update(0, keys(), none());
  return { camera, d };
};

describe('input is applied in the frame it arrives (Explore)', () => {
  it('a key moves the camera in the first update that sees it', () => {
    const { camera, d } = explore();
    const before = camera.position.clone();
    d.update(1 / 60, keys('KeyD'), none());
    expect(camera.position.distanceTo(before)).toBeGreaterThan(0);
  });
  it('a drag moves the view by the whole drag in that update (the grabbed ground point follows the pointer)', () => {
    const { d } = explore();
    const x0 = d.view.x, z0 = d.view.z;
    d.update(1 / 60, keys(), { ...none(), dragStart: { x: 0, y: 0 }, dragAt: { x: 0.4, y: 0.2 } });
    expect(Math.hypot(d.view.x - x0, d.view.z - z0)).toBeGreaterThan(1);
    // and the next frame with no pointer movement adds nothing but the coast after a release
    const x1 = d.view.x, z1 = d.view.z;
    d.update(1 / 60, keys(), { ...none(), dragAt: { x: 0.4, y: 0.2 } });
    expect(Math.hypot(d.view.x - x1, d.view.z - z1)).toBeLessThan(1e-6);
  });
  it('a wheel notch changes the distance in that update', () => {
    const { d } = explore();
    const dist0 = d.view.dist;
    d.update(1 / 60, keys(), { ...none(), zoom: [{ factor: 0.8, at: { x: 0, y: 0 } }] });
    expect(d.view.dist).toBeLessThan(dist0);
  });
});

describe('the Walk camera', () => {
  const walk = (lag?: number) => {
    const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 600);
    const f = new FollowCamera(cam, 'follow');
    if (lag !== undefined) f.lagS = lag;
    f.update(0, new THREE.Vector3(), { lookDelta: { x: 0, y: 0 }, wheelDelta: 0 } as unknown as Input);
    return { cam, f };
  };
  it('turns, tilts and zooms in the frame the input arrives, whatever the follow lag is', () => {
    for (const lag of [undefined, 0, 1]) {
      const { cam, f } = walk(lag);
      const yaw = f.yaw, pitch = f.pitch, dist = f.dist, at = cam.position.clone();
      f.update(1 / 60, new THREE.Vector3(), { lookDelta: { x: 40, y: 20 }, wheelDelta: 100 } as unknown as Input);
      expect(f.yaw).not.toBe(yaw); expect(f.pitch).not.toBe(pitch); expect(f.dist).not.toBe(dist);
      expect(cam.position.distanceTo(at)).toBeGreaterThan(0);
    }
  });
  it('trails the hero by the paper-spec lag by default, and follows him rigidly at a lag of 0', () => {
    const lagged = walk(), rigid = walk(0);
    const goal = new THREE.Vector3(10, 0, 0), still = { lookDelta: { x: 0, y: 0 }, wheelDelta: 0 } as unknown as Input;
    expect(lagged.f.lagS).toBe(SPRING_LAG_S);
    lagged.f.update(1 / 60, goal, still); rigid.f.update(1 / 60, goal, still);
    expect(lagged.f.look.x).toBeLessThan(5);
    expect(rigid.f.look.x).toBe(10);
  });
});
