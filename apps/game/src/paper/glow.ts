/**
 * Lit panes on printed cards (headlights, tail lamps, shop bulbs): the kit gives a card with a `P.glow` map an
 * emissive material; this registry drives all of them from the game clock's pane glow (PANE_GLOW), so a lamp is a
 * faint print by day and lit at night. Cloned cards share their materials, so one update lights every copy.
 */
import * as THREE from 'three';
import { PANE_GLOW } from './materials.ts';

/** Emissive strength of a printed pane by day and at full night (the kit's glow values: > 1 turns into soft bokeh). */
export const GLOW_DAY = 0.2;
export const GLOW_NIGHT = 1.6;

const registry = new Set<THREE.MeshLambertMaterial>();

/** Register every material under `root` that carries an emissive map (a card printed with `P.glow`). */
export function registerGlow(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
      const lm = m as THREE.MeshLambertMaterial;
      if (lm.emissiveMap && !registry.has(lm)) { registry.add(lm); n++; }
    }
  });
  return n;
}

/** Drop the materials under `root` from the registry (its cards are about to be drawn with another material). */
export function forgetGlow(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of ([] as THREE.Material[]).concat(mesh.material)) registry.delete(m as THREE.MeshLambertMaterial);
  });
}

/** The emissive strength for a pane-glow value (0 by day .. 1.6 at night). */
export function glowFor(pane: number): number {
  return GLOW_DAY + (GLOW_NIGHT - GLOW_DAY) * Math.min(1, Math.max(0, pane / 1.6));
}

/** Set every registered pane from the current mood's glow; call once per frame (cheap: a handful of materials). */
export function updateGlow(pane: number = PANE_GLOW.value): void {
  const v = glowFor(pane);
  for (const m of registry) m.emissiveIntensity = v;
}

export function glowCount(): number { return registry.size; }
