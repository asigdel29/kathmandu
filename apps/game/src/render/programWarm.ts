// A program's first draw reads its uniforms and attributes back from the driver, and in a debug-checked renderer its logs, one GL call
// each. For a tile's worth of programs that is tens of milliseconds inside one frame, long after the program was linked in the
// background. `ProgramWarmer` does that first read ahead of the draw instead, a few milliseconds of it per frame.
import type * as THREE from 'three';

interface WarmProgram { getUniforms(): unknown }
/** The part of the renderer the warmer reads: the program each material was last given. */
export interface WarmRenderer { properties: { get(m: THREE.Material): { currentProgram?: WarmProgram } } }

export interface WarmOptions {
  /** Most milliseconds of reads one frame takes (at least one program is read per frame). */
  budgetMs?: number;
  now?: () => number;
  /** Runs `f` on the next frame; a test drives it by hand. */
  nextFrame?: (f: () => void) => void;
  /** If no frame comes within this many ms (a tab in the background), the rest is read at once. */
  fallbackMs?: number;
}

export class ProgramWarmer {
  private readonly queue: WarmProgram[] = [];
  private readonly seen = new WeakSet<WarmProgram>();
  private waiting: (() => void)[] = [];
  private scheduled = false;
  private readonly budget: number;
  private readonly now: () => number;
  private readonly nextFrame: (f: () => void) => void;
  private readonly fallbackMs: number;

  constructor(private readonly renderer: WarmRenderer, o: WarmOptions = {}) {
    this.budget = o.budgetMs ?? 3;
    this.now = o.now ?? (() => performance.now());
    this.nextFrame = o.nextFrame ?? ((f) => { requestAnimationFrame(() => f()); });
    this.fallbackMs = o.fallbackMs ?? 250;
  }

  /** Queue every program an object's materials run (and its custom depth materials'); resolves once they have all been read. */
  warm(root: THREE.Object3D): Promise<void> {
    const mats = new Set<THREE.Material>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      for (const m of [mesh.material, mesh.customDepthMaterial, mesh.customDistanceMaterial]) {
        if (Array.isArray(m)) for (const x of m) mats.add(x); else if (m) mats.add(m);
      }
    });
    for (const m of mats) {
      const p = this.renderer.properties.get(m).currentProgram;
      if (p && !this.seen.has(p)) { this.seen.add(p); this.queue.push(p); }
    }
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
      this.read(this.queue.shift()!);
      if (this.now() - start >= this.budget) break;
    }
    if (this.queue.length > 0) this.schedule(); else this.release();
  }

  /** No frame came: read what is left now rather than leave a tile waiting on it. */
  private drain(): void {
    while (this.queue.length > 0) this.read(this.queue.shift()!);
  }

  private read(p: WarmProgram): void {
    try { p.getUniforms(); } catch { /* a program that failed to link reports it at its first draw */ }
  }

  private release(): void {
    const w = this.waiting; this.waiting = [];
    for (const r of w) r();
  }
}
