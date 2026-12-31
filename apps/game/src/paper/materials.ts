/**
 * Interim paper materials (P0 bridge until the printed pieces of P1-P4 land): every existing building, prop,
 * vehicle and character renders through the kit's dead-matte paper material, its base colour taken from
 * the spec palette or from its current colour, the paper fibre on top, no specular. The silhouette cut edge comes
 * from the lens's edge pass (paper/moods.ts LENS_DAY edgeLine).
 */
import * as THREE from 'three';
import { paperMaterial, type PaperTextures } from './lib/paperkit-3d.js';
import { PALETTE } from './palette.ts';

/** Strength of the lit panes and lamp glows (0 by day, ~1.6 at full night); the light moods drive it. */
export const PANE_GLOW = { value: 0 };
/**
 * How far the flat roofs have turned to their far colour (0 near, 1 far). From far out the pale slab is the colour of the ground and the
 * shadows are smaller than a pixel, so a district would read as an empty page. It follows the free camera's distance, not the pixel's:
 * a street view, with its far houses, never changes.
 */
export const FAR_ROOF = { value: 0 };
/** The free camera's distances (m) between which the flat roofs turn. */
export const FAR_ROOF_M = [700, 1500] as const;


const vec3 = (hex: string) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };


/**
 * Paper with an emissive term from a vertex attribute (a lamp mask): glows in `color` scaled by PANE_GLOW at night.
 * `attr` names a float attribute, or `surf.z` style access on a vec3 one.
 */
export function glowingPaper(paper: PaperTextures | null, opts: { vertexColors?: boolean; attr: string; type: 'float' | 'vec3'; expr: string; color: string; gain: number; key: string }): THREE.MeshLambertMaterial {
  const m = paperMaterial({ vertexColors: opts.vertexColors ?? false, map: paper?.map ?? null, normalMap: paper?.normalMap ?? null });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uPaneGlow = PANE_GLOW;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute ${opts.type} ${opts.attr};\nvarying float vGlowMask;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlowMask = ${opts.expr};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPaneGlow;\nvarying float vGlowMask;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += ${opts.color === 'vertex' ? 'vColor.rgb' : vec3(opts.color)} * vGlowMask * uPaneGlow * ${opts.gain.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => `paper-glow-${opts.key}`;
  m.userData.paper = true;
  return m;
}

/** Shared matte paper materials by colour (and whether the geometry carries uv for the fibre / vertex colours). */
export class PaperMaterials {
  private cache = new Map<string, THREE.Material>();
  private swept = new WeakMap<THREE.Material, Map<string, THREE.Material>>();
  constructor(readonly paper: PaperTextures) {}

  /** A matte paper card in `color`; `uv` false leaves the fibre off (geometry without uv cannot carry it). */
  matte(color: THREE.ColorRepresentation, { vertexColors = false, uv = true, side = THREE.FrontSide as THREE.Side, decal = false } = {}): THREE.MeshLambertMaterial {
    const key = `${new THREE.Color(color).getHexString()}|${vertexColors}|${uv}|${side}|${decal}`;
    let m = this.cache.get(key) as THREE.MeshLambertMaterial | undefined;
    if (!m) {
      m = paperMaterial({ color, vertexColors, side, map: uv ? this.paper.map : null, normalMap: uv ? this.paper.normalMap : null, normalScale: 0.5 });
      if (decal) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
      m.userData.paper = true;
      this.cache.set(key, m);
    }
    return m;
  }

  /** The paper version of a material loaded from a model file (colour, texture, vertex colours, glow kept). */
  convert(src: THREE.Material, hasUv: boolean): THREE.Material {
    if (src.userData.paper) return src;
    const s = src as THREE.MeshStandardMaterial;
    if (!(s.isMeshStandardMaterial || (s as unknown as THREE.MeshPhongMaterial).isMeshPhongMaterial || (s as unknown as THREE.MeshLambertMaterial).isMeshLambertMaterial)) return src;
    let byUv = this.swept.get(src);
    if (!byUv) { byUv = new Map(); this.swept.set(src, byUv); }
    const k = String(hasUv);
    let m = byUv.get(k);
    if (!m) {
      const map = s.map ?? null;
      const pm = paperMaterial({
        color: s.color, vertexColors: s.vertexColors, side: s.side,
        map: map ?? (hasUv ? this.paper.map : null), normalMap: hasUv ? this.paper.normalMap : null, normalScale: 0.4,
        alphaTest: s.alphaTest,
      });
      if (s.emissiveMap || (s.emissive && s.emissive.getHex() !== 0)) { pm.emissive.copy(s.emissive); pm.emissiveMap = s.emissiveMap; pm.emissiveIntensity = s.emissiveIntensity; }
      pm.transparent = s.transparent; pm.opacity = s.opacity;
      pm.userData.paper = true;
      byUv.set(k, pm);
      m = pm;
    }
    return m;
  }

  /** Put every lit surface under `root` on paper (meshes that already are stay as they are). */
  sweep(root: THREE.Object3D): number {
    let n = 0;
    const visit = (o: THREE.Object3D): void => {
      // a subtree that is only kept to be read (a landmark's cards behind its sheets) is never drawn: nothing in it to put on paper
      if (o.userData.noSweep) return;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const hasUv = !!mesh.geometry?.getAttribute('uv');
        if (Array.isArray(mesh.material)) {
          if (!mesh.material.every((x) => x.userData.paper)) { mesh.material = mesh.material.map((x) => this.convert(x, hasUv)); n++; }
        } else if (!mesh.material.userData.paper) {
          const c = this.convert(mesh.material, hasUv);
          if (c !== mesh.material) { mesh.material = c; n++; } else mesh.material.userData.paper = true; // basic, sprite: leave, and stop re-checking
        }
      }
      const kids = o.children;
      for (let i = 0; i < kids.length; i++) visit(kids[i]!);
    };
    visit(root);
    return n;
  }
}
