/**
 * Instancing paper cards. The kit builds each card as its own mesh with three materials (face, side, back) and its own
 * print canvas; a street has thousands of props, so a prop kind is baked once: every card of a variant is flattened onto
 * ONE atlas (its prints, a swatch per side colour) and ONE material, and the variant's cards are merged into one
 * geometry that is drawn as one instanced mesh (one draw call per variant, one in the shadow pass).
 *
 * The cards that rise (a crossed tree's halves swing out of the page, a box fold's walls open) are also kept apart,
 * with their pose sampled over the rise, so a prop that is rising draws part by part and settles into the merged mesh.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paperMaterial, type PaperTextures } from '../lib/paperkit-3d.js';

/** Rise samples: the pose of every part at p = 0 .. 1 in this many steps. */
export const RISE_STEPS = 24;
const GUTTER = 6;
const MAX_ATLAS = 4096;

export interface BakedPart {
  /** The card on its own, flattened onto the variant's atlas, in its own frame. */
  geometry: THREE.BufferGeometry;
  /** The card's pose relative to the prop at p = 1. */
  local: THREE.Matrix4;
  /** Poses at p = 0..1 (RISE_STEPS + 1 matrices, column-major), null when the card does not move relative to the prop. */
  samples: Float32Array | null;
}

export interface Baked {
  /** All cards merged at p = 1, in prop coordinates (origin on the page at the prop's foot, facing +Z, metres). */
  geometry: THREE.BufferGeometry;
  material: THREE.MeshLambertMaterial;
  parts: BakedPart[];
  /** Printed panes that glow at night (an emissive atlas exists). */
  glows: boolean;
  bounds: THREE.Box3;
}

interface Region { x: number; y: number; w: number; h: number }

const nrmCache = new WeakMap<PaperTextures, THREE.Texture>();
/** The paper normal map read through the second uv set (the original card coordinates, in metres). */
function normalMapUv1(paper: PaperTextures): THREE.Texture {
  let t = nrmCache.get(paper);
  if (!t) { t = paper.normalMap.clone(); t.channel = 1; t.needsUpdate = true; nrmCache.set(paper, t); }
  return t;
}

type MatLike = THREE.MeshLambertMaterial & { emissiveMap: THREE.Texture | null };
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface BakeOptions {
  /** The one colour every lit pane glows in (a prop kind's lamp colour). */
  glowColor?: string;
  /** Print each pane's own glow colour into the glow atlas instead (a vehicle has warm headlights, red tail lamps and a blue beacon on one sheet). */
  tintGlow?: boolean;
  /** The widest the atlas may be, pixels (a shelf wraps there); a print wider than this still gets its own shelf. */
  width?: number;
  /** The side of the glow atlas against the colour atlas (1): a few lit windows do not need the colour's detail. */
  glowScale?: number;
  /** The bleed round each print, pixels (6): less where the prints are so small that the bleed outweighs them. */
  gutter?: number;
}

/** A canvas of the page, or an offscreen one where there is no page (a test). */
function newCanvas(w: number, h: number): AnyCanvas {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
}
const ctxOf = (c: AnyCanvas): Ctx => c.getContext('2d') as Ctx;

/** A pane's glow print multiplied by its glow colour, at the size it takes on the atlas. */
function tinted(pane: HTMLCanvasElement, color: string, w: number, h: number): AnyCanvas {
  const c = newCanvas(w, h), g = ctxOf(c);
  g.drawImage(pane, 0, 0, w, h);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  return c;
}

/** Flatten the cards under `root` onto one atlas and one material; `root` must sit at the origin, unparented. */
export function bakeVariant(root: THREE.Object3D, paper: PaperTextures, opts: BakeOptions = {}): Baked {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  const followers: THREE.Object3D[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    if (typeof o.userData.follow === 'function') followers.push(o);
  });
  const rel = (m: THREE.Mesh) => m.matrixWorld.clone();
  const local0 = meshes.map(rel);

  // pose samples over the rise
  const samples: (Float32Array | null)[] = meshes.map(() => null);
  if (followers.length) {
    const arrs = meshes.map(() => new Float32Array((RISE_STEPS + 1) * 16));
    for (let k = 0; k <= RISE_STEPS; k++) {
      for (const f of followers) (f.userData.follow as (p: number) => void)(k / RISE_STEPS);
      root.updateMatrixWorld(true);
      meshes.forEach((m, i) => m.matrixWorld.toArray(arrs[i]!, k * 16));
    }
    for (const f of followers) (f.userData.follow as (p: number) => void)(1);
    root.updateMatrixWorld(true);
    meshes.forEach((m, i) => {
      // keep samples only for the cards that actually move
      const a = arrs[i]!; let moves = false;
      for (let j = 0; j < 16 && !moves; j++) if (Math.abs(a[j]! - a[RISE_STEPS * 16 + j]!) > 1e-6) moves = true;
      samples[i] = moves ? a : null;
    });
  }
  return flattenOnto(meshes, local0, samples, paper, opts);
}

/**
 * Flatten the given cards onto one atlas and one material. Each part is the card in its own frame, with `local` the
 * card's world matrix as it stands now (the caller has brought the matrices up to date); the merged geometry is in
 * that world frame.
 */
export function bakeCards(meshes: THREE.Mesh[], paper: PaperTextures, opts: BakeOptions = {}): Baked {
  return flattenOnto(meshes, meshes.map((m) => m.matrixWorld.clone()), meshes.map(() => null), paper, opts);
}

function flattenOnto(meshes: THREE.Mesh[], local0: THREE.Matrix4[], samples: (Float32Array | null)[], paper: PaperTextures, opts: BakeOptions): Baked {
  // gather the canvases and the solid colours the cards use
  const canvases = new Map<HTMLCanvasElement, Region>();
  const solids = new Map<string, Region>();
  const glowOf = new Map<HTMLCanvasElement, { pane: HTMLCanvasElement; color: string }>();
  const matsOf = (m: THREE.Mesh): MatLike[] => (Array.isArray(m.material) ? m.material : [m.material]) as MatLike[];
  const isPrint = (mat: MatLike): boolean => !!mat.map && mat.map !== paper.map && !!mat.map.image;
  for (const m of meshes) for (const mat of matsOf(m)) {
    if (isPrint(mat)) {
      const c = mat.map!.image as HTMLCanvasElement;
      if (!canvases.has(c)) canvases.set(c, { x: 0, y: 0, w: c.width, h: c.height });
      const e = mat.emissiveMap?.image as HTMLCanvasElement | undefined;
      if (e && !glowOf.has(c)) glowOf.set(c, { pane: e, color: `#${mat.emissive.getHexString()}` });
    } else {
      const key = `#${mat.color.getHexString()}`;
      if (!solids.has(key)) solids.set(key, { x: 0, y: 0, w: 4, h: 4 });
    }
  }
  // shelf packing, tallest first
  const gutter = opts.gutter ?? GUTTER;
  const items = [...canvases.values()].sort((a, b) => b.h - a.h);
  let cx = gutter, cy = gutter, rowH = 0, aw = 0;
  for (const r of items) {
    if (cx > gutter && cx + r.w + gutter > (opts.width ?? MAX_ATLAS)) { cx = gutter; cy += rowH + gutter; rowH = 0; }
    r.x = cx; r.y = cy; cx += r.w + gutter; rowH = Math.max(rowH, r.h); aw = Math.max(aw, cx);
  }
  cy += rowH + gutter;
  let sx = gutter;
  for (const r of solids.values()) { r.x = sx; r.y = cy; sx += r.w + gutter; }
  aw = Math.max(aw, sx);
  const ah = cy + 4 + gutter;
  const atlas = newCanvas(Math.max(8, aw), ah);
  const g = ctxOf(atlas);
  g.fillStyle = '#d9c8a8'; g.fillRect(0, 0, atlas.width, atlas.height);
  let glowAtlas: AnyCanvas | null = null;
  if (glowOf.size) {
    const gs = opts.glowScale ?? 1;
    glowAtlas = newCanvas(Math.max(1, Math.ceil(atlas.width * gs)), Math.max(1, Math.ceil(atlas.height * gs)));
    const gg = ctxOf(glowAtlas); gg.fillStyle = '#000'; gg.fillRect(0, 0, glowAtlas.width, glowAtlas.height);
    gg.scale(glowAtlas.width / atlas.width, glowAtlas.height / atlas.height); // drawn in the colour atlas's pixels: the uv are shared
  }
  for (const [c, r] of canvases) {
    g.drawImage(c, r.x - gutter, r.y - gutter, r.w + 2 * gutter, r.h + 2 * gutter); // edge bleed for the mip chain
    g.drawImage(c, r.x, r.y);
    const e = glowOf.get(c);
    if (e && glowAtlas) ctxOf(glowAtlas).drawImage(opts.tintGlow ? tinted(e.pane, e.color, r.w, r.h) : e.pane, r.x, r.y, r.w, r.h);
  }
  for (const [hex, r] of solids) { g.fillStyle = hex; g.fillRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4); }

  // flatten each card: uv into the atlas (the original card coordinates kept in uv1 for the paper's relief), colour
  // in the vertex colours (a card's tint and its side colour)
  const parts: BakedPart[] = [];
  const flat: THREE.BufferGeometry[] = [];
  const tmp = new THREE.Color();
  meshes.forEach((m, mi) => {
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const n = src.getAttribute('position').count;
    const pos = (src.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    const nrm = (src.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array;
    const uv = (src.getAttribute('uv') as THREE.BufferAttribute).array as Float32Array;
    const out = { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(n * 2), uv1: new Float32Array(uv), col: new Float32Array(n * 3) };
    const groups = src.groups.length ? src.groups : [{ start: 0, count: n, materialIndex: 0 }];
    const mats = matsOf(m);
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0] ?? mats[0]!;
      const print = isPrint(mat);
      const reg = print ? canvases.get(mat.map!.image as HTMLCanvasElement)! : solids.get(`#${mat.color.getHexString()}`)!;
      const rep = print ? mat.map!.repeat : new THREE.Vector2(0, 0), off = print ? mat.map!.offset : new THREE.Vector2(0.5, 0.5);
      tmp.copy(mat.color);
      for (let v = gr.start; v < gr.start + gr.count; v++) {
        const u = uv[v * 2]! * rep.x + off.x, w = uv[v * 2 + 1]! * rep.y + off.y; // 0..1 across the card's canvas, v up
        const cu = print ? Math.min(1, Math.max(0, u)) : 0.5, cv = print ? Math.min(1, Math.max(0, w)) : 0.5;
        out.uv[v * 2] = (reg.x + cu * reg.w) / atlas.width;
        out.uv[v * 2 + 1] = 1 - (reg.y + (1 - cv) * reg.h) / atlas.height;
        if (print) { out.col[v * 3] = tmp.r; out.col[v * 3 + 1] = tmp.g; out.col[v * 3 + 2] = tmp.b; }
        else { out.col[v * 3] = 1; out.col[v * 3 + 1] = 1; out.col[v * 3 + 2] = 1; } // swatch carries the side colour
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(out.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(out.nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(out.uv, 2));
    geo.setAttribute('uv1', new THREE.BufferAttribute(out.uv1, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(out.col, 3));
    if (src !== m.geometry) src.dispose();
    // the part on its own, in its own frame; the merged mesh takes its pose at p = 1
    parts.push({ geometry: geo, local: local0[mi]!, samples: samples[mi]! });
    flat.push(geo.clone().applyMatrix4(local0[mi]!));
  });
  const geometry = mergeGeometries(flat, false)!;
  geometry.computeBoundingBox();
  for (const f of flat) f.dispose();

  const tex = new THREE.CanvasTexture(atlas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = paper.map.anisotropy;
  const material = paperMaterial({ map: tex, normalMap: normalMapUv1(paper), normalScale: 0.6, vertexColors: true });
  material.userData.paper = true;
  if (glowAtlas) {
    const e = new THREE.CanvasTexture(glowAtlas); e.colorSpace = THREE.SRGBColorSpace;
    material.emissiveMap = e; material.emissive.set(opts.tintGlow ? '#ffffff' : opts.glowColor ?? '#ffc45a'); material.emissiveIntensity = 0;
    material.userData.glows = true;
  }
  return { geometry, material, parts, glows: !!glowAtlas, bounds: geometry.boundingBox!.clone() };
}
