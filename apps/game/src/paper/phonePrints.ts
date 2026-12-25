/**
 * On a phone the prints of the things that stay small on the screen are on the GPU at a share of their side. The full
 * prints are kept here, and the player's own vehicle takes them while it is driven. A small print has pixels in the page
 * only while it is being sent to the GPU, so the page holds each picture once.
 */
import * as THREE from 'three';

const KEYS = ['map', 'emissiveMap'] as const;
type Printed = THREE.MeshLambertMaterial;
/** The share of its full side a print takes; 1 keeps every print as it is. */
let share = 1;
/** The full print behind each small one. */
const full = new WeakMap<THREE.Texture, THREE.Texture>();

/** The materials already given small prints. While a vehicle is driven they hold the full ones, which stay. */
const done = new WeakSet<Printed>();

/** Sets the share for the prints shrunk from now on (the drawing quality decides it, before anything is baked). */
export function setPrintShare(s: number): void { share = s; }

/** Puts smaller copies of a material's prints in their place. The uv of a sheet are fractions of it, so nothing else changes. */
export function shrinkPrints(material: Printed | undefined): void {
  if (share >= 1 || !material || done.has(material)) return;
  done.add(material);
  for (const key of KEYS) {
    const print = material[key];
    if (!print || full.has(print)) continue;
    const from = print.image as HTMLCanvasElement;
    const canvas = document.createElement('canvas');
    const w = Math.max(1, Math.round(from.width * share)), h = Math.max(1, Math.round(from.height * share));
    canvas.width = canvas.height = 0;
    const small = new THREE.CanvasTexture(canvas);
    small.colorSpace = print.colorSpace; small.anisotropy = print.anisotropy;
    // The renderer asks for the picture when it sends it (the first time, and again after a restored context): it is drawn
    // then, and emptied after the upload. A print that is never drawn on screen costs the page nothing.
    Object.defineProperty(small.source, 'data', {
      get: () => {
        if (!canvas.width) { canvas.width = w; canvas.height = h; canvas.getContext('2d')!.drawImage(from, 0, 0, w, h); }
        return canvas;
      },
    });
    small.onUpdate = () => { canvas.width = canvas.height = 0; };
    small.userData.drawnOnUse = true; // whoever only wants to know that there is a picture must not read it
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
