/**
 * On a phone the prints of the things that stay small on the screen are on the GPU at a share of their side. The full
 * prints are kept here, and the player's own vehicle takes them while it is driven.
 */
import * as THREE from 'three';

const KEYS = ['map', 'emissiveMap'] as const;
type Printed = THREE.MeshLambertMaterial;
/** The share of its full side a print takes; 1 keeps every print as it is. */
let share = 1;
/** The full print behind each small one. */
const full = new WeakMap<THREE.Texture, THREE.Texture>();

/** Sets the share for the prints shrunk from now on (the drawing quality decides it, before anything is baked). */
export function setPrintShare(s: number): void { share = s; }

/** Puts smaller copies of a material's prints in their place. The uv of a sheet are fractions of it, so nothing else changes. */
export function shrinkPrints(material: Printed | undefined): void {
  if (share >= 1 || !material) return;
  for (const key of KEYS) {
    const print = material[key];
    if (!print || full.has(print)) continue;
    const from = print.image as HTMLCanvasElement;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(from.width * share)); canvas.height = Math.max(1, Math.round(from.height * share));
    canvas.getContext('2d')!.drawImage(from, 0, 0, canvas.width, canvas.height);
    const small = new THREE.CanvasTexture(canvas);
    small.colorSpace = print.colorSpace; small.anisotropy = print.anisotropy;
    full.set(small, print);
    material[key] = small;
  }
}

/** Gives the materials under `root` their full prints. The returned call puts the small ones back and takes the full ones off the GPU. */
export function useFullPrints(root: THREE.Object3D): () => void {
  const swapped: [Printed, (typeof KEYS)[number], THREE.Texture][] = [];
  root.traverse((o) => {
    for (const material of [(o as THREE.Mesh).material ?? []].flat() as Printed[]) for (const key of KEYS) {
      const small = material[key], big = small && full.get(small);
      if (!big) continue;
      material[key] = big;
      swapped.push([material, key, small]);
    }
  });
  return () => {
    for (const [material, key, small] of swapped) { material[key]!.dispose(); material[key] = small; }
  };
}
