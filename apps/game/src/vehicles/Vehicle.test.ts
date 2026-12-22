import { describe, expect, it } from 'vitest';
import type { VehicleTuning } from '@ktm/schema';
import { approach, kmhToMs, msToKmh, steerLimit } from './Vehicle.ts';

const tuning: VehicleTuning = {
  wheels: 4, maxSpeedKmh: 90, width: 1.7, length: 4, height: 1.5, massKg: 1100,
  engineForce: 4500, brakeForce: 60, handbrakeForce: 120, maxSteerDeg: 32,
  steerFadeStartKmh: 60, steerFadeEndKmh: 120, wheelRadius: 0.32, suspensionRestLength: 0.3,
  suspensionStiffness: 30, suspensionCompression: 4.4, suspensionRelaxation: 2.3, frictionSlip: 2.5, leanMaxDeg: 0,
};
const maxSteer = (32 * Math.PI) / 180;

describe('unit conversion', () => {
  it('converts m/s and km/h', () => {
    expect(msToKmh(10)).toBeCloseTo(36);
    expect(kmhToMs(90)).toBeCloseTo(25);
    expect(kmhToMs(msToKmh(7.3))).toBeCloseTo(7.3);
  });
});

describe('steerLimit', () => {
  it('is the full lock up to the fade start', () => {
    expect(steerLimit(0, tuning)).toBeCloseTo(maxSteer);
    expect(steerLimit(60, tuning)).toBeCloseTo(maxSteer);
  });
  it('eases to half lock midway through the fade', () => {
    const mid = steerLimit(90, tuning);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(maxSteer);
    expect(mid).toBeCloseTo(maxSteer / 2);
  });
  it('is zero at and beyond the fade end', () => {
    expect(steerLimit(120, tuning)).toBe(0);
    expect(steerLimit(150, tuning)).toBe(0);
  });
  it('never increases with speed', () => {
    let prev = Infinity;
    for (let k = 0; k <= 150; k += 0.5) {
      const v = steerLimit(k, tuning);
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
  });
  it('is symmetric in reverse', () => {
    for (const k of [0, 30, 75, 90, 110, 150]) expect(steerLimit(-k, tuning)).toBeCloseTo(steerLimit(k, tuning));
  });
});

describe('approach', () => {
  it('moves toward the target without overshooting and reaches it', () => {
    let v = 0;
    for (let i = 0; i < 100; i++) {
      const next = approach(v, 0.5, 2, 1 / 60);
      expect(next).toBeGreaterThanOrEqual(v);
      expect(next).toBeLessThanOrEqual(0.5);
      v = next;
    }
    expect(v).toBe(0.5);
    let w = 0.4;
    for (let i = 0; i < 100; i++) { w = approach(w, -0.2, 3, 1 / 60); expect(w).toBeGreaterThanOrEqual(-0.2); }
    expect(w).toBe(-0.2);
    expect(approach(1, 0, 100, 1)).toBe(0);
  });
});

describe('a parked vehicle far from the lens', () => {
  it('is drawn in full near the lens, as one mesh without a shadow far from it, not at all at a few pixels, in full while driven', async () => {
    const THREE = await import('three');
    const { installCanvas } = await import('../paper/buildings/testing.ts');
    const { paperTextures } = await import('../paper/lib/paperkit-3d.js');
    const { DynamicCull } = await import('../render/dynamicCull.ts');
    const { SHADOW_DISTANCE_M } = await import('../paper/look.ts');
    const { VehicleTunings } = await import('@ktm/schema');
    const { Vehicle } = await import('./Vehicle.ts');
    const tunings = VehicleTunings.parse((await import('../../../../world/vehicles.json')).default).vehicles;
    installCanvas();
    const paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as never, { size: 64 });
    const draws = (root: import('three').Object3D) => {
      let camera = 0, shadow = 0;
      const walk = (o: import('three').Object3D) => { if (!o.visible) return; const m = o as import('three').Mesh; if (m.isMesh) { camera++; if (m.castShadow) shadow++; } o.children.forEach(walk); };
      walk(root);
      return { camera, shadow };
    };
    const scene = new THREE.Scene();
    const cull = new DynamicCull();
    const c = new THREE.PerspectiveCamera(70, 1.6, 0.5, 5000);
    c.position.set(0, 50, 60); c.lookAt(0, 0, 0); c.updateMatrixWorld(true);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    const sun = new THREE.Vector3(0.1, 1, 0.1);
    for (const type of ['taxi', 'motorbike', 'bus'] as const) {
      const v = new Vehicle(scene, type, tunings[type], new THREE.Vector3(0, 0, 0), 0.3, paper);
      cull.add(v.group, 8, 4);
      const at = (d: number, focal = 1000) => { v.detail({ x: 0, y: 0, z: d, focalPx: focal }, cull); scene.updateMatrixWorld(); cull.update(frustum, sun); return draws(v.group); };
      const full = at(5);
      expect(full.camera, type).toBeGreaterThan(2);
      expect(full.shadow, type).toBe(full.camera);
      // 100 m off with a 500 px focal length: a few dozen pixels, one mesh, still within the shadow distance
      const far = at(100, 500);
      expect(far.camera, type).toBe(1);
      expect(far.shadow, type).toBe(1);
      // past the shadow distance: no shadow
      expect(at(SHADOW_DISTANCE_M * 1.2), type).toEqual({ camera: 1, shadow: 0 });
      // under a couple of pixels: not drawn, and the cull steps over it
      expect(at(1e5).camera, type).toBe(0);
      expect(cull.isHidden(v.group), type).toBe(true);
      // close again: in full, with its shadow
      expect(at(5), type).toEqual(full);
      // driven, it is drawn in full however small it is
      v.occupied = true;
      expect(at(1e5), type).toEqual(full);
      v.occupied = false;
      // without a cull it hides itself
      v.detail({ x: 0, y: 0, z: 1e5, focalPx: 1000 });
      expect(v.group.visible, type).toBe(false);
      v.detail({ x: 0, y: 0, z: 5, focalPx: 1000 });
      expect(v.group.visible, type).toBe(true);
      v.dispose();
    }
  }, 120_000);
});

describe('a vehicle with a body back in full', () => {
  it('stands in the pose of its body in the frame it comes back, not in the pose it had when it went far', async () => {
    const THREE = await import('three');
    const { installCanvas } = await import('../paper/buildings/testing.ts');
    const { paperTextures } = await import('../paper/lib/paperkit-3d.js');
    const { VehicleTunings } = await import('@ktm/schema');
    const { Vehicle } = await import('./Vehicle.ts');
    const tunings = VehicleTunings.parse((await import('../../../../world/vehicles.json')).default).vehicles;
    installCanvas();
    const paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as never, { size: 64 });
    const v = new Vehicle(new THREE.Scene(), 'taxi', tunings.taxi, new THREE.Vector3(0, 0, 0), 0, paper);
    const wheel = { suspension: 0.3, steering: 0, rotation: 0 };
    const body = { translation: () => ({ x: 0, y: 1, z: 0 }), rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }), wheel: () => wheel, steerAngle: 0, speedMs: 0, dispose: () => {} };
    (v as unknown as { body: unknown }).body = body;
    const rig = (v as unknown as { rig: import('./paperVehicle.ts').VehicleRig }).rig;
    const w = rig.wheels[0]!;
    const near = { x: 0, y: 0, z: 5, focalPx: 1000 }, far = { x: 0, y: 0, z: 100, focalPx: 500 };
    v.syncVisual();
    v.detail(far);
    // far, it rolls on and steers: its hinges are left alone
    wheel.rotation = 2; wheel.steering = 0.3; wheel.suspension = 0.2;
    v.syncVisual();
    const stale = w.spin.rotation.x;
    v.detail(near);
    expect(w.spin.rotation.x).not.toBe(stale);
    expect(w.spin.rotation.x).toBeCloseTo(2 * w.spinScale);
    expect(w.pivot.rotation.y).toBeCloseTo(0.3);
    // entered while far: posed as it comes back in full
    v.detail(far);
    wheel.rotation = 5;
    v.syncVisual();
    v.occupied = true;
    v.detail(far);
    expect(w.spin.rotation.x).toBeCloseTo(5 * w.spinScale);
    v.dispose();
  }, 120_000);
});
