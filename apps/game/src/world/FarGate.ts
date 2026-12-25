import type * as THREE from 'three';
import type { FarField } from './FarField.ts';
/** Below this camera distance the far page is not drawn and nothing is fetched. */
export const FAR_FROM_M = 1500;

/**
 * Stands in for the far valley page. Its code is a chunk of its own: the page is not drawn (nor a byte fetched for it) while the
 * camera is nearer than `FAR_FROM_M`, so a start at the valley's home view needs none of it. The chunk is asked for once the camera
 * first looks from farther (or once the first frame is out, with `prefetch`), and the page takes over from there.
 */
export class FarGate {
  private real?: FarField;
  private pending?: Promise<FarField>;
  /** The page's code did not download: `update` (every frame) leaves it, `load` and `retry` ask again. */
  private failed = false;
  constructor(private make: () => Promise<FarField>) {}

  /** The page itself, once its code is in. */
  get field(): FarField | undefined { return this.real; }

  /** Ask for the page's code now (and make the page, which draws nothing until the camera is far). */
  load(): Promise<FarField> {
    return (this.pending ??= this.make().then((f) => (this.real = f), (e: unknown) => { this.pending = undefined; this.failed = true; throw e; }));
  }

  update(target: THREE.Vector3, viewDist: number, loaded: ReadonlyMap<string, unknown>): void {
    if (this.real) this.real.update(target, viewDist, loaded);
    else if (!this.failed && viewDist >= FAR_FROM_M) void this.load().catch(() => undefined);
  }

  /** Ask again for the sheets that did not come (`FarField.retry`). */
  retry(): void { this.real?.retry(); if (this.failed) void this.load().catch(() => undefined); }

  heightAt(x: number, z: number): number | undefined { return this.real?.heightAt(x, z); }
}
