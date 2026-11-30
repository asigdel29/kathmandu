import * as THREE from 'three';

export interface LifeKind { reset(r: () => number): void; update(dt: number): void; seed: number; day: number; night: number }
export interface Life {
  group: THREE.Group;
  fallers(o?: Record<string, unknown>): LifeKind;
  motes(o?: Record<string, unknown>): LifeKind;
  flyers(o?: Record<string, unknown>): LifeKind;
  flock(o?: Record<string, unknown>): LifeKind;
  puffs(o?: Record<string, unknown>): LifeKind;
  mist(o?: Record<string, unknown>): LifeKind;
  cloudShadows(o?: Record<string, unknown>): LifeKind;
  bursts(o?: Record<string, unknown>): LifeKind;
  critter(node: THREE.Object3D, o?: Record<string, unknown>): LifeKind;
  update(dt: number, at?: THREE.Vector3 | null): void;
  reset(at?: THREE.Vector3 | null): void;
  setNight(k: number): void;
  readonly time: number;
}
export function createLife(o: { scene: THREE.Object3D; camera: THREE.Camera; heroHeight?: number; seed?: number; wind?: [number, number]; box?: { w: number; d: number; h: number }; groundY?: ((x: number, z: number) => number | undefined) | null }): Life;
export const cuts: Record<string, () => [number, number][]>;
