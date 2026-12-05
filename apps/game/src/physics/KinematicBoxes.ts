import RAPIER from '@dimforge/rapier3d-compat';
import type { Physics } from './Physics.ts';

/** Kinematic cuboids the physics world carries for the ambient traffic near a driven vehicle, by car id. */
export class KinematicBoxes {
  private boxes = new Map<number, { body: RAPIER.RigidBody; collider: RAPIER.Collider }>();
  constructor(private physics: Physics) {}

  get size(): number { return this.boxes.size; }
  has(id: number): boolean { return this.boxes.has(id); }

  /** Create the box for `id`, or move it to the pose (it reaches it during the next physics step). */
  put(id: number, x: number, y: number, z: number, yaw: number, halfWidth: number, halfHeight: number, halfLength: number): void {
    const rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    const c = this.boxes.get(id);
    if (c) { c.body.setNextKinematicTranslation({ x, y, z }); c.body.setNextKinematicRotation(rot); return; }
    const w = this.physics.world;
    const body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setRotation(rot));
    const collider = w.createCollider(RAPIER.ColliderDesc.cuboid(halfWidth, halfHeight, halfLength), body);
    this.boxes.set(id, { body, collider });
  }

  drop(id: number): void {
    const c = this.boxes.get(id);
    if (!c) return;
    this.physics.world.removeRigidBody(c.body); // removes the attached collider too
    this.boxes.delete(id);
  }

  dispose(): void { for (const id of [...this.boxes.keys()]) this.drop(id); }
}
