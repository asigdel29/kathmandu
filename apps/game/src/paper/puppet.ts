/**
 * Paper puppets: the hero, the pedestrians and the drivers, built as small 3D models of printed cards on hinges.
 * (Interface only for now: the card models land with the figure work.)
 */
import * as THREE from 'three';
import type { PaperTextures } from './lib/paperkit-3d.js';

export type PuppetKind = 'hero' | 'kurta' | 'jeans' | 'school' | 'sari' | 'rider';
/** How a seated figure sits: legs forward in a car, astride on a motorbike. */
export type Seat = 'car' | 'bike';
export interface PuppetOpts {
  /** Torso, head, headgear and the two arm cards only (a driver seen over a door): no legs, no bag. */
  bust?: boolean;
  /** Seeds the small per-person variation (height +-4 %, a tone step). */
  seed?: number;
}

/** Hips of a seated figure above the point under them, and how far the legs reach forward of it (metres, hero size). */
export const SEATED_HIP_M = 0.34;
export const SEATED_REACH_M = 0.62;

export interface Puppet {
  readonly kind: PuppetKind;
  /** Origin on the ground under the feet, faces +Z; the hero is 1.7 m tall. Yaw it to turn. */
  readonly group: THREE.Group;
  readonly height: number;
  /** Gait phase in radians: advances with distance walked (moved / stride x pi), never with time. */
  readonly phase: number;
  /** Advance by `moved` metres really covered; `dt` eases the walking amount toward the speed. */
  step(moved: number, dt: number, speed: number): void;
  /** Fold to a seated pose (hinge rotations only), or null to stand again. */
  setSeat(seat: Seat | null): void;
  /** 0 on the ground .. 1 at the top of a jump (arms up, legs tucked). */
  setAir(amount: number): void;
}

export function createPuppet(kind: PuppetKind, _paper: PaperTextures, _opts: PuppetOpts = {}): Puppet {
  const group = new THREE.Group();
  return { kind, group, height: 1.7, phase: 0, step() {}, setSeat() {}, setAir() {} };
}
