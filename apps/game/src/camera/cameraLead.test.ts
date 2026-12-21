/**
 * The lead of the chase camera: in a ride the look-at point settles ahead of the vehicle along its velocity, so the player
 * sees more road in front than behind. On foot, at rest, under reduced motion and with `?camlag=0` nothing leads.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Input } from '../input/Input.ts';
import { readConfig } from '../config.ts';
import { type CameraMode, FollowCamera, LEAD_MAX_M, LEAD_MAX_VIEW_FRACTION, LEAD_TIME_S, leadDistance } from './FollowCamera.ts';

const STEP = 1 / 60;
const still = { lookDelta: { x: 0, y: 0 }, wheelDelta: 0 } as unknown as Input;

/** A chase camera on a target at the origin, in a mode, north behind it. */
function rig(mode: CameraMode): { f: FollowCamera; at: THREE.Vector3 } {
  const f = new FollowCamera(new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 600), 'follow');
  const at = new THREE.Vector3();
  f.setMode(mode);
  f.update(0, at, still);
  return { f, at };
}

/** `got` is `want` to within half a step of travel at `speed`: the spring reads a goal that moves in steps. */
function near(got: number, want: number, speed: number): void {
  expect(Math.abs(got - want)).toBeLessThan(Math.abs(speed) * STEP * 0.5 + 0.01);
}

/** Moves the target along +z at `speed` m/s for `seconds`, one camera update for each step. */
function travel(r: { f: FollowCamera; at: THREE.Vector3 }, speed: number, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    r.at.z += speed * STEP;
    r.f.update(STEP, r.at, still, undefined, 0);
  }
}

describe('leadDistance', () => {
  it('is the speed times the lead time, up to a limit in metres and a limit in parts of the view distance', () => {
    expect(leadDistance(0, 36)).toBe(0);
    expect(leadDistance(4, 36)).toBeCloseTo(4 * LEAD_TIME_S, 9);
    expect(leadDistance(200, 40)).toBe(LEAD_MAX_M);
    expect(leadDistance(200, 10)).toBeCloseTo(10 * LEAD_MAX_VIEW_FRACTION, 9);
    // close in, the vehicle stays well inside the frame
    expect(leadDistance(200, 6)).toBeLessThan(1.2);
  });
});

describe('the lead of the chase camera', () => {
  it('settles ahead of a vehicle at 20 m/s by the lead distance', () => {
    const r = rig('drive');
    travel(r, 20, 6);
    const lead = leadDistance(20, r.f.dist);
    expect(lead).toBeGreaterThan(3);
    near(r.f.look.z - r.at.z, lead, 20);
    expect(r.f.look.x).toBeCloseTo(0, 3);
  });

  it('leads in Sail and Fly as in Drive', () => {
    for (const mode of ['sail', 'fly'] as const) {
      const r = rig(mode);
      travel(r, 10, 6);
      near(r.f.look.z - r.at.z, leadDistance(10, r.f.dist), 10);
    }
  });

  it('is zero at rest, and comes back to zero after a stop without a jerk', () => {
    const r = rig('drive');
    travel(r, 0, 1);
    expect(r.f.look.z).toBeCloseTo(r.at.z, 6);
    travel(r, 20, 4);
    // the stop: the look-at point eases back, and no update moves it more than a fast vehicle moves in a frame
    let worst = 0;
    for (let i = 0; i < 240; i++) {
      const z = r.f.look.z;
      r.f.update(STEP, r.at, still, undefined, 0);
      worst = Math.max(worst, Math.abs(r.f.look.z - z));
    }
    expect(worst).toBeLessThan(20 * STEP * 1.01);
    expect(r.f.look.z).toBeCloseTo(r.at.z, 2);
  });

  it('points behind the vehicle in reverse', () => {
    const r = rig('drive');
    travel(r, -5, 6);
    near(r.f.look.z - r.at.z, -leadDistance(5, r.f.dist), 5);
  });

  it('does not lead on foot: the look-at point trails the walker as before', () => {
    const r = rig('foot');
    travel(r, 5.5, 6);
    near(r.f.look.z - r.at.z, -5.5 * r.f.lagS, 5.5);
  });

  it('is off with a lead scale of 0 (reduced motion): the camera moves as it did without a lead', () => {
    const led = rig('drive'), plain = rig('foot');
    led.f.leadScale = 0;
    for (let i = 0; i < 300; i++) {
      led.at.z += 20 * STEP; plain.at.z += 20 * STEP;
      led.f.update(STEP, led.at, still, undefined, 0);
      plain.f.update(STEP, plain.at, still, undefined, 0);
      expect(led.f.look.z).toBe(plain.f.look.z);
    }
  });

  it('scales with the lead scale', () => {
    const r = rig('drive');
    r.f.leadScale = 0.5;
    travel(r, 20, 6);
    const full = leadDistance(20, r.f.dist), trail = 20 * r.f.lagS;
    near(r.f.look.z - r.at.z, 0.5 * (full + trail) - trail, 20);
  });

  it('keeps `?camlag=0` rigid: the look-at point is on the vehicle in each frame', () => {
    const r = rig('drive');
    r.f.lagS = 0;
    for (let i = 0; i < 120; i++) {
      r.at.z += 20 * STEP;
      r.f.update(STEP, r.at, still, undefined, 0);
      expect(r.f.look.z).toBe(r.at.z);
    }
  });

  it('does not take a teleport for speed: a snap starts the lead from zero', () => {
    const r = rig('drive');
    travel(r, 20, 4);
    r.at.set(500, 0, -300);
    r.f.snap();
    r.f.update(STEP, r.at, still, undefined, 0);
    expect(r.f.look.x).toBe(500);
    expect(r.f.look.z).toBe(-300);
    r.f.update(STEP, r.at, still, undefined, 0);
    expect(r.f.look.distanceTo(new THREE.Vector3(500, r.f.look.y, -300))).toBeLessThan(1e-6);
  });

  it('applies the turn, tilt and zoom of the player whole in the frame, with a lead in progress', () => {
    const r = rig('foot'); // on foot nothing else turns the view
    r.f.setMode('drive');
    travel(r, 20, 2);
    const moved = { lookDelta: { x: 40, y: 20 }, wheelDelta: 100 } as unknown as Input;
    const yaw = r.f.yaw, pitch = r.f.pitch, dist = r.f.dist;
    r.f.update(0, r.at, moved, undefined, 0);
    expect(r.f.yaw).toBeCloseTo(yaw - 40 * 0.0025, 12);
    expect(r.f.pitch).toBeCloseTo(pitch + 20 * 0.035, 12);
    expect(r.f.dist).toBeCloseTo(dist * Math.exp(0.1), 9);
  });
});

describe('?camlead', () => {
  it('scales the lead from 0 to 1 and is unset by default', () => {
    expect(readConfig('', '/').cameraLead).toBeUndefined();
    expect(readConfig('?camlead=0', '/').cameraLead).toBe(0);
    expect(readConfig('?camlead=0.5', '/').cameraLead).toBe(0.5);
    expect(readConfig('?camlead=3', '/').cameraLead).toBeUndefined();
    expect(readConfig('?camlead=x', '/').cameraLead).toBeUndefined();
  });
});
