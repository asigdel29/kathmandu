/**
 * What the game does with a lost drawing context once the loop has stopped and the game has saved (render/contextWatch.ts
 * listens, main.ts does those two at once). It comes with the interface's late chunk (late/uiKit.ts).
 *
 * A phone can take the WebGL context back when it needs the memory. The card says the picture stopped. When the
 * context is back, the renderer rebuilds its programs, buffers and textures from the CPU copies it still holds. A few
 * parts give their CPU copy back once it is on the GPU (a tile's masks, the far range): `salvage` finds them, so that
 * they draw nothing instead of failing every frame, and the card says a reload brings them back. The world is not
 * loaded again.
 */
import * as THREE from 'three';
import { ContextCard } from '../ui/ContextCard.ts';

/** What the game hands over: the renderer, the scenes it draws, and how to run its loop again or reload. */
export interface Gpu { renderer: THREE.WebGLRenderer; roots(): THREE.Object3D[]; resume(): void; reload(): void }

let card: ContextCard | undefined;
let missing = false;
const cardOf = (g: Gpu): ContextCard => (card ??= new ContextCard(document.body, g.reload));
const blankCanvas = (): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = c.height = 1; return c; };

/** The context is gone: show the card (unless it came back meanwhile). */
export function contextLost(g: Gpu): void {
  if (g.renderer.getContext().isContextLost()) cardOf(g).lost();
}

/** The context is back: salvage, run the loop again, and tell the player whether some paper waits for a reload. */
export function contextRestored(g: Gpu): void {
  if (g.renderer.getContext().isContextLost()) return; // lost again meanwhile: the next return does this
  let found = 1;
  try { const r = salvage(g.roots(), blankCanvas); found = r.hidden + r.blanked; } finally {
    missing ||= found > 0;
    g.renderer.shadowMap.needsUpdate = true;
    g.resume();
    cardOf(g).back(missing);
  }
}

const EMPTY = new THREE.BufferGeometry();
/** A closed ImageBitmap has a size of 0. */
const gone = (img: unknown): boolean => typeof img === 'object' && img !== null && 'close' in img && (img as unknown as { width: number }).width === 0;

/**
 * After a restore: a mesh with a buffer whose array was given back gets an empty geometry (it draws nothing), and a texture whose
 * pixels were given back (a closed bitmap, or `userData.cpuFreed`) gets a blank picture. Returns how many of each it found.
 */
export function salvage(roots: readonly THREE.Object3D[], blank: () => TexImageSource): { hidden: number; blanked: number } {
  let hidden = 0, blanked = 0;
  const seen = new Set<THREE.Texture>();
  const fix = (v: unknown): void => {
    if (!(v instanceof THREE.Texture) || seen.has(v)) return;
    seen.add(v);
    if (v.userData.blanked) return;
    const closed = gone(v.image);
    if (!closed && !v.userData.cpuFreed) return;
    if (closed) v.image = blank();
    v.userData.blanked = true; v.needsUpdate = true; blanked++;
  };
  for (const root of roots) root.traverse((o) => {
    const m = o as THREE.Mesh;
    const g = m.geometry as THREE.BufferGeometry | undefined;
    if (g && g !== EMPTY) {
      const idx = g.getIndex();
      if ((idx && idx.array === null) || Object.values(g.attributes).some((a) => (a as THREE.BufferAttribute).array === null)) { m.geometry = EMPTY; hidden++; }
    }
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      for (const v of Object.values(x)) fix(v);
      for (const u of Object.values((x as THREE.ShaderMaterial).uniforms ?? {})) fix((u as { value?: unknown }).value);
    }
  });
  return { hidden, blanked };
}
