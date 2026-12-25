// A texture is sent to the GPU the first time something is drawn with it, inside that frame: a tile's masks, a prop's
// sheet, a shop board's print, tens of milliseconds in one frame for a tile's worth. `TextureUploader` sends them ahead of
// the first draw instead, at most a millisecond of uploads per frame (#210: GPU uploads on a 1 ms per-frame budget), while
// what needs them waits to be shown. An upload is not split: one texture whose upload alone is longer than the budget still
// goes in one frame (at least one is started each frame, so nothing waits for ever).
import * as THREE from 'three';

export interface UploadOptions {
  /** Most milliseconds of uploads one frame starts (at least one texture is uploaded per frame). */
  budgetMs?: number;
  now?: () => number;
  /** Runs `f` on the next frame; a test drives it by hand. */
  nextFrame?: (f: () => void) => void;
  /** If no frame comes within this many ms (a tab in the background), the rest is uploaded at once. */
  fallbackMs?: number;
}

/** The per-frame upload budget of #210, ms. */
export const UPLOAD_BUDGET_MS = 1;

const take = (v: unknown, out: Set<THREE.Texture>): void => { if (v instanceof THREE.Texture && (v.userData.drawnOnUse || v.image)) out.add(v); };

/** The textures an object's materials read (their maps, and a shader material's texture uniforms), each once. */
export function texturesOf(root: THREE.Object3D): THREE.Texture[] {
  const out = new Set<THREE.Texture>();
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    for (const m of [mesh.material, mesh.customDepthMaterial]) {
      if (Array.isArray(m)) for (const x of m) mats.add(x); else if (m) mats.add(m);
    }
  });
  for (const m of mats) {
    for (const v of Object.values(m)) take(v, out);
    const u = (m as THREE.ShaderMaterial).uniforms;
    if (u) for (const x of Object.values(u)) take((x as { value?: unknown } | undefined)?.value, out);
  }
  return [...out];
}

export class TextureUploader {
  private readonly queue: THREE.Texture[] = [];
  private readonly seen = new WeakSet<THREE.Texture>();
  private waiting: (() => void)[] = [];
  private scheduled = false;
  private readonly budget: number;
  private readonly now: () => number;
  private readonly nextFrame: (f: () => void) => void;
  private readonly fallbackMs: number;
  /** While nothing is animating (the loading screen) there is no frame to spare: everything is uploaded at once. */
  eager = false;
  /** Milliseconds the last frame's uploads took. */
  lastFrameMs = 0;

  /** `upload`: sends one texture to the GPU (`renderer.initTexture`). A texture it fails on is left to its first draw: nothing waits on it. */
  constructor(private readonly send: (t: THREE.Texture) => void, o: UploadOptions = {}) {
    this.budget = o.budgetMs ?? UPLOAD_BUDGET_MS;
    this.now = o.now ?? (() => performance.now());
    this.nextFrame = o.nextFrame ?? ((f) => { requestAnimationFrame(() => f()); });
    this.fallbackMs = o.fallbackMs ?? 250;
  }

  /** Queue every texture of an object not yet sent; resolves once they all have been. */
  warm(root: THREE.Object3D): Promise<void> {
    for (const t of texturesOf(root)) if (!this.seen.has(t)) { this.seen.add(t); this.queue.push(t); }
    if (this.eager) { this.drain(); this.release(); return Promise.resolve(); }
    return new Promise<void>((resolve) => {
      if (this.queue.length === 0 && !this.scheduled) { resolve(); return; }
      this.waiting.push(resolve);
      this.schedule();
    });
  }

  private schedule(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    let ran = false;
    const run = (): void => { if (ran) return; ran = true; clearTimeout(timer); this.scheduled = false; this.step(); };
    const timer = setTimeout(() => { this.drain(); run(); }, this.fallbackMs);
    this.nextFrame(run);
  }

  private step(): void {
    const start = this.now();
    while (this.queue.length > 0) {
      this.upload(this.queue.shift()!);
      if (this.now() - start >= this.budget) break;
    }
    this.lastFrameMs = this.now() - start;
    if (this.queue.length > 0) this.schedule(); else this.release();
  }

  private drain(): void {
    while (this.queue.length > 0) this.upload(this.queue.shift()!);
  }

  private upload(t: THREE.Texture): void {
    try { this.send(t); } catch (e) { console.warn('texture upload ahead of its first draw failed:', e); }
  }

  private release(): void {
    const w = this.waiting; this.waiting = [];
    for (const r of w) r();
  }
}
