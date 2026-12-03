import type * as THREE from 'three';

/** What the warmer needs of the renderer. */
export interface TextureUploader { initTexture(texture: THREE.Texture): void }

/**
 * Puts new cards' textures on the GPU a few at a time, between frames, instead of all at once in the frame that first draws them.
 * A texture's first draw uploads it, and a burst of two dozen small canvases (a figure's cards) can stall the thread for 100 ms when the
 * GPU process is behind: the command buffer to it is full and the upload waits for room. Queued here, they go up a few per frame,
 * and one that stalls ends its frame's share, so the next one waits for the next frame.
 */
export class TextureWarmer {
  private queue: THREE.Texture[] = [];
  private queued = new WeakSet<THREE.Texture>();

  /** `bytes`: RGBA bytes of texture to upload per call of `step` (the first of a call goes up whatever its size); `ms`: a call ends once this long has passed. */
  constructor(private readonly renderer: TextureUploader, private readonly bytes = 96 * 1024, private readonly ms = 2) {}

  /** Textures waiting for their turn. */
  get pending(): number { return this.queue.length; }

  /** Queue the map of every material under `root` that has not been queued before (a clone shares its template's materials: they are queued once). */
  add(root: THREE.Object3D): number {
    let n = 0;
    root.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | THREE.MeshBasicMaterial[] | undefined;
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        const t = m?.map;
        if (t?.image && !t.isRenderTargetTexture && !this.queued.has(t)) { this.queued.add(t); this.queue.push(t); n++; }
      }
    });
    return n;
  }

  /** Upload what the frame's share allows; returns how many textures went up. */
  step(now: () => number = () => performance.now()): number {
    let n = 0, bytes = 0;
    const t0 = now();
    while (this.queue.length) {
      const t = this.queue.shift()!;
      const size = ((t.image as { width?: number }).width ?? 0) * ((t.image as { height?: number }).height ?? 0) * 4;
      if (n > 0 && bytes + size > this.bytes) { this.queue.unshift(t); break; }
      this.renderer.initTexture(t);
      n++; bytes += size;
      if (now() - t0 >= this.ms) break;
    }
    return n;
  }
}
