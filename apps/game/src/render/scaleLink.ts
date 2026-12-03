import * as THREE from 'three';
import type { PaperLook } from '../paper/look.ts';

/**
 * What a lower render scale draws with that the full scale does not: the blur at that scale's tap count, the grade pass into a plain 8-bit
 * target (the full scale grades onto the canvas, a different program key), and the pass that stretches the result onto the canvas. Each on a
 * stand-in with the target it is drawn into, to be compiled before a step down needs it (a link in the middle of a frame holds it 50 to
 * 100 ms). Loaded on its own once the first frame is up: nothing here is needed before.
 */
export function scaleStandIns(look: PaperLook, levels: readonly number[]): { object: THREE.Object3D; target: THREE.WebGLRenderTarget | null }[] {
  const quad = (m: THREE.Material) => new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  const blur = look.blurStandIn().object as THREE.Mesh, dof = blur.material as THREE.ShaderMaterial;
  const taps = new Set<number>([dof.defines.TAPS as number]);
  const out: { object: THREE.Object3D; target: THREE.WebGLRenderTarget | null }[] = [];
  for (const s of levels.filter((l) => l < 1)) {
    const n = look.post.tapsFor(s);
    if (taps.has(n)) continue;
    taps.add(n);
    const m = dof.clone(); m.defines = { ...dof.defines, TAPS: n };
    out.push({ object: quad(m), target: look.post.rtDof });
  }
  if (levels.some((l) => l < 1)) {
    out.push({ object: quad(look.post.grade), target: new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false }) }, { object: quad(look.post.blit), target: null });
  }
  return out;
}
