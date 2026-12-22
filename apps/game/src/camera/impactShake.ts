/**
 * The crash shake: each impact of the driven vehicle adds its strength to the chase camera's trauma. The camera's own
 * `shakeScale` (reduced motion, `?shake=0`, the motion setting) decides how much of it shows.
 */
import type { ImpactBus } from '../vehicles/impactBus.ts';

/** What the shake needs of the camera. */
export interface Shakeable { addTrauma(amount: number): void }

/** Shake `camera` on every impact on `bus`; the returned function stops it. */
export function shakeOnImpacts(bus: ImpactBus, camera: Shakeable): () => void {
  return bus.on((e) => { camera.addTrauma(e.strength); });
}
