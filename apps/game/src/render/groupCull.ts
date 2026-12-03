import * as THREE from 'three';

/** The longest shadow a culled group is assumed to throw into view, m: past this a shadow is not worth keeping a group for. */
export const MAX_SHADOW_REACH_M = 400;

interface Entry { center: THREE.Vector3; radius: number; height: number; wasVisible: boolean }

/**
 * Culls whole groups (a landmark, a tile, the airfield) by one test each, instead of every mesh in them in each pass: a
 * group whose bounds are out of view is hidden, and the renderer steps over all of it (its draw lists, its matrices, its
 * shadow pass). A group is kept while the shadow it throws could fall into view: its bounds are widened by the horizontal
 * length of the shadow of its top, which is its height over the tangent of the key light's elevation.
 */
export class GroupCull {
  private readonly items = new Map<THREE.Object3D, Entry>();
  /** The camera's frustum as of the last update: what else that is culled by view (the crowd) tests against. */
  readonly frustum = new THREE.Frustum();
  private readonly pv = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  private readonly box = new THREE.Box3();

  /** Groups hidden at the last update. */
  hidden = 0;

  /** Cull `root`, a group that does not move: its bounds are taken now, from the matrices it has. */
  add(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    this.box.makeEmpty().setFromObject(root);
    if (this.box.isEmpty()) return;
    const s = this.box.getBoundingSphere(new THREE.Sphere());
    this.items.set(root, { center: s.center, radius: s.radius, height: Math.max(0, this.box.max.y - this.box.min.y), wasVisible: root.visible });
  }

  remove(root: THREE.Object3D): void {
    const e = this.items.get(root);
    if (e) root.visible = true;
    this.items.delete(root);
  }

  /** The culled roots. */
  roots(): IterableIterator<THREE.Object3D> { return this.items.keys(); }
  has(root: THREE.Object3D): boolean { return this.items.has(root); }
  get count(): number { return this.items.size; }

  /** `toLight`: the direction from the scene to the key light (any length). */
  update(camera: THREE.Camera, toLight: THREE.Vector3): void {
    if (this.items.size === 0) { this.hidden = 0; return; }
    const horizontal = Math.hypot(toLight.x, toLight.z);
    const tanElev = Math.max(0.15, toLight.y / (horizontal || 1e-6));
    camera.updateMatrixWorld(); // the camera has moved since it was last drawn: its matrices must be the ones about to be drawn
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    let hidden = 0;
    for (const [root, e] of this.items) {
      this.sphere.center.copy(e.center);
      this.sphere.radius = e.radius + Math.min(MAX_SHADOW_REACH_M, e.height / tanElev);
      const inView = this.frustum.intersectsSphere(this.sphere);
      if (inView !== root.visible) root.visible = inView;
      if (!inView) hidden++;
    }
    this.hidden = hidden;
  }
}
