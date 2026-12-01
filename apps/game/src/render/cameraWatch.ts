import * as THREE from 'three';

/**
 * Tells whether the camera has moved since the last look. Any camera input (Explore pan, turn, zoom, tilt, a glide's
 * inertia, a fly-to, Walk) ends in a different pose or lens, so a held screen can keep drawing exactly while this is true.
 * It reads the pose the tick left, before the draw touches it.
 */
export class CameraWatch {
  private readonly pos = new THREE.Vector3(NaN, NaN, NaN);
  private readonly quat = new THREE.Quaternion();
  private fov = NaN;
  private zoom = NaN;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** True once per change: the first look after any move of the camera answers true, the next (unmoved) answers false. */
  moved(): boolean {
    const c = this.camera;
    const same = c.position.equals(this.pos) && c.quaternion.equals(this.quat) && c.fov === this.fov && c.zoom === this.zoom;
    if (same) return false;
    this.pos.copy(c.position); this.quat.copy(c.quaternion); this.fov = c.fov; this.zoom = c.zoom;
    return true;
  }
}
