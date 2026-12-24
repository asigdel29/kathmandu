/** The camera arm against a street of walls, and against the physics world's colliders. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WalkWorld } from '../physics/walker.ts';
import { WallBuilder } from '../physics/walls.ts';
import { Physics } from '../physics/Physics.ts';
import { cameraArm, freeOfWalls, type FreeShare } from './cameraArm.ts';

const target = new THREE.Vector3(0, 1, 0);
/** Where the chase camera puts itself: 11 m behind (+z) and 8.7 m up. */
const chase = () => new THREE.Vector3(0, 9.7, 11);
const house = (walk: WalkWorld, z0: number, z1: number, height: number) => {
  const b = new WallBuilder();
  b.ring([[-10, z0], [10, z0], [10, z1], [-10, z1]], 0, height);
  walk.set(`${z0}`, b.grid());
};
/** Frames of 1/60 s; where the camera ends. */
const settle = (arm: ReturnType<typeof cameraArm>, frames: number, snap = false) => {
  const cam = new THREE.Vector3();
  for (let i = 0; i < frames; i++) arm(cam.copy(chase()), target, 1 / 60, snap && i === 0);
  return cam;
};

describe('cameraArm', () => {
  it('leaves a clear view alone', () => {
    expect(settle(cameraArm(() => 1), 1, true).distanceTo(chase())).toBeLessThan(1e-9);
  });

  it('lifts over a house behind rather than go into it', () => {
    const walk = new WalkWorld();
    house(walk, 6, 20, 9);
    const cam = settle(cameraArm((a, b) => freeOfWalls(walk, a, b)), 1, true);
    expect(walk.inside(cam.x, cam.z, cam.y, cam.y)).toBe(false);
    expect(cam.y).toBeGreaterThan(9.7);
    expect(cam.distanceTo(target)).toBeGreaterThan(8); // not down on the vehicle
  });

  it('is not moved in an open place inside walls that do not close', () => {
    // a landmark's mesh: a wall to one side only, which an even-odd count takes for "inside" all round
    const walk = new WalkWorld();
    const b = new WallBuilder();
    b.segment(20, -30, 20, 30, 0, 30);
    walk.set('hero', b.grid());
    expect(settle(cameraArm((a, c) => freeOfWalls(walk, a, c)), 1, true).distanceTo(chase())).toBeLessThan(1e-9);
  });

  it('goes in fast and out slowly', () => {
    let blocked: number = 1;
    const free: FreeShare = () => blocked;
    const arm = cameraArm(free);
    const far = settle(arm, 1, true).distanceTo(target);
    blocked = 0.75;
    const near = settle(arm, 12).distanceTo(target); // 0.2 s
    expect(near).toBeLessThan(far * 0.77);
    blocked = 1;
    expect(settle(arm, 12).distanceTo(target)).toBeLessThan(near + (far - near) * 0.35);
    expect(settle(arm, 300).distanceTo(target)).toBeCloseTo(far, 1);
  });
});

describe('Physics.free', () => {
  let physics: Physics;
  beforeAll(async () => {
    physics = await Physics.create();
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(10, 10, 1).setTranslation(0, 0, 6));
    const car = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 2, 2).setGravityScale(0));
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(1, 1, 1), car);
    physics.step(1 / 60);
  });

  it('stops at a building and passes a vehicle', () => {
    const share = physics.free(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 2, 10), 0.3);
    expect(share).toBeCloseTo(0.47, 1); // the wall's face is at z = 5, less the ball
  });
});
