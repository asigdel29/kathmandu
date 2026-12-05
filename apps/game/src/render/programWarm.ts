// A program's first draw reads its uniforms and attributes back from the driver, and in a debug-checked renderer its logs, one GL call
// each. For a tile's worth of programs that is tens of milliseconds inside one frame, long after the program was linked in the
// background. `ProgramWarmer` does that first read ahead of the draw instead, a few milliseconds of it per frame.
import * as THREE from 'three';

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
  /** While nothing is animating (the loading screen) there is no frame to spare the reads from: they are all made at once. */
  eager = false;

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


/** The side the shadow pass draws, by the side the card is drawn (the table the renderer's shadow map uses). */
const SHADOW_SIDE: Record<number, THREE.Side> = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

type Source = THREE.Material & { map?: THREE.Texture | null; alphaMap?: THREE.Texture | null; alphaTest: number; alphaToCoverage?: boolean; displacementMap?: THREE.Texture | null; displacementScale?: number };

/**
 * The shadow pass draws whatever casts a shadow with a depth material, a program `compile` never builds (it builds what the main pass
 * draws), so the first frame the sun lights a new pool or tile links one on this thread: tens of ms inside one frame. This returns
 * stand-ins for that pass: for each shadow-casting mesh under `root`, a mesh of the same geometry and instancing wearing the depth material
 * the shadow map will give it (the mesh's own, or the stock one set to the card's map, cut-out and side), so that compiling them builds
 * the very programs the shadow pass will ask for. Nothing here is added to the scene.
 */
export function shadowStandIns(root: THREE.Object3D): THREE.Group {
  const out = new THREE.Group();
  const stock = new THREE.MeshDepthMaterial(); // as the renderer's own: basic depth packing
  const made = new Map<string, THREE.MeshDepthMaterial>();
  const customs = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow || (mesh as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const src = m as Source | undefined;
      if (!src || !src.visible) continue;
      const side = src.shadowSide ?? SHADOW_SIDE[src.side] ?? src.side;
      const alphaTest = src.alphaToCoverage === true ? 0.5 : src.alphaTest;
      let depth: THREE.MeshDepthMaterial;
      const own = mesh.customDepthMaterial as THREE.MeshDepthMaterial | undefined;
      if (own) {
        // a material the mesh brought: used as it is (a clone would lose its shader hooks), once, set as the renderer sets it at the draw
        if (customs.has(own)) continue;
        customs.add(own); depth = own;
      } else {
        // the renderer's stock material, and a copy for each combination of cut-out, map and side
        const key = `${side}|${alphaTest}|${src.map ? 1 : 0}|${src.alphaMap ? 1 : 0}|${src.displacementMap && src.displacementScale !== 0 ? 1 : 0}`;
        let d = made.get(key);
        if (!d) { d = stock.clone(); made.set(key, d); }
        depth = d;
      }
      depth.side = side; depth.alphaTest = alphaTest; depth.map = src.map ?? null; depth.alphaMap = src.alphaMap ?? null;
      const inst = mesh as THREE.InstancedMesh;
      const stand = inst.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, depth, 1) : new THREE.Mesh(mesh.geometry, depth);
      if (inst.isInstancedMesh && inst.instanceColor) (stand as THREE.InstancedMesh).instanceColor = inst.instanceColor;
      stand.frustumCulled = false;
      out.add(stand);
    }
  });
  return out;
}

/**
 * `renderer.compile` gathers the target scene's lights by walking every object in it, on each call: with the heroes in (hundreds of
 * meshes each) that walk is tens of ms, and a tile or a pool asks for one compile apiece. This answers that walk from a list of the
 * scene's visible lights instead, refreshed now and then, for the length of one compile call.
 */
export class LightWalk {
  private lights: THREE.Object3D[] = [];
  private at = -Infinity;
  constructor(private readonly scene: THREE.Object3D, private readonly maxAgeMs = 5000, private readonly now: () => number = () => performance.now()) {}

  /** Forget the list (a light was added, removed or shown): the next call walks the scene again. */
  invalidate(): void { this.at = -Infinity; }

  /** Runs `f` (a compile call) with the scene's visible-object walk reduced to its lights. */
  during<T>(f: () => T): T {
    const t = this.now();
    if (t - this.at > this.maxAgeMs) {
      const found: THREE.Object3D[] = [];
      this.scene.traverseVisible((o) => { if ((o as THREE.Light).isLight) found.push(o); });
      this.lights = found; this.at = t;
    }
    const lights = this.lights, scene = this.scene as { traverseVisible: (cb: (o: THREE.Object3D) => unknown) => void };
    const own = Object.prototype.hasOwnProperty.call(scene, 'traverseVisible'), was = scene.traverseVisible;
    scene.traverseVisible = (cb) => { for (const l of lights) cb(l); };
    try { return f(); } finally { if (own) scene.traverseVisible = was; else delete (scene as { traverseVisible?: unknown }).traverseVisible; }
  }
}
