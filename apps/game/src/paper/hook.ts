/**
 * The capture hook `window.__papercraft`, as the paper kit's harness exposes it, so the kit's capture script can drive
 * the game on a fixed clock: every review frame is `restart(); step(T)`, never a grab of the free-running loop.
 */
import * as THREE from 'three';

export interface WalkResult { reached: number; of: number; stuck: boolean; blockedBy: string | null; heroPos: [number, number, number] }
export interface PaperHook {
  /** Back to t = 0: the start time of day, the player at the start, the camera on its first frame. */
  restart(): void;
  /** Advance the fixed clock by `sec` (stops the live loop) and render; returns the clock time. */
  step(sec: number, fps?: number): number;
  /** Back to the live loop. */
  resume(): void;
  /** Standing pieces whose origin is in the frame (meshes and prop instances). */
  cards(): number;
  /** The hero's card pairs that cut into each other (empty while the hero is not yet a paper model). */
  clips(): { a: string; b: string; kind: string; depth: number; at: string }[];
  /** Walk the hero through waypoints on the fixed clock (the capture script's walk= shot). */
  walkPath(points: [number, number][]): WalkResult;
  /** Put the camera on (x, z) at `dist` and hold it until restart(). */
  look(x: number, z: number, dist?: number, y?: number): void;
  heroPos: THREE.Vector3;
  readonly time: number;
  ready: boolean;
  buildMs: number;
  pieces: number;
  hasHero: boolean;
  frame: { w: number; h: number; fovY: number; aspect: number };
  [k: string]: unknown;
}

declare global { interface Window { __papercraft?: PaperHook } }

const _v = new THREE.Vector3(), _m = new THREE.Matrix4();

/** Count the standing pieces in frame: every visible mesh (not a ground sheet) and every prop instance whose origin projects inside it. */
export function countCards(scene: THREE.Scene, camera: THREE.Camera, isGround: (o: THREE.Object3D) => boolean = () => false): number {
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  let n = 0;
  const inFrame = () => { _v.project(camera); return Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1 && _v.z < 1; };
  scene.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh || isGround(o) || mesh.userData.noCount) return;
    if (mesh.isInstancedMesh) {
      for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, _m); _v.setFromMatrixPosition(_m).applyMatrix4(mesh.matrixWorld); if (_m.elements[0] !== 0 && inFrame()) n++; }
      return;
    }
    _v.setFromMatrixPosition(o.matrixWorld);
    if (inFrame()) n++;
  });
  return n;
}
