import type * as THREE from 'three';
import type { FarField, FarTile } from './FarField.ts';
/** From this camera distance the overview's code is not waited for: it is asked for at once. */
export const FAR_FROM_M = 1500;

/**
 * Stands in for the valley overview (FarField), whose code is a chunk of its own: the loading screen waits for none of it. The
 * chunk is asked for when the loading screen has gone, or at once when the camera looks from farther than `FAR_FROM_M`.
 */
export class FarGate {
  private real?: FarField;
  private pending?: Promise<FarField>;
  /** The page's code did not download: `update` (every frame) leaves it, `load` and `retry` ask again. */
  private failed = false;
  constructor(private make: () => Promise<FarField>) {}

  /** The page itself, once its code is in. */
  get field(): FarField | undefined { return this.real; }

  /** Ask for the page's code now (and make the page, which fetches its picture). */
  load(): Promise<FarField> {
    return (this.pending ??= this.make().then((f) => (this.real = f), (e: unknown) => { this.pending = undefined; this.failed = true; throw e; }));
  }

  update(target: THREE.Vector3, viewDist: number, loaded: ReadonlyMap<string, FarTile>): void {
    if (this.real) this.real.update(target, viewDist, loaded);
    else if (!this.failed && viewDist >= FAR_FROM_M) void this.load().catch(() => undefined);
  }

  /** Ask again for the sheets that did not come (`FarField.retry`). */
  retry(): void { this.real?.retry(); if (this.failed) void this.load().catch(() => undefined); }

  heightAt(x: number, z: number): number | undefined { return this.real?.heightAt(x, z); }
}
