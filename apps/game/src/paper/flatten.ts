/**
 * One draw for each card of a hinged construction (a vehicle, a figure). The kit builds a card as a mesh with three
 * materials (face, side, back), which the renderer draws as three calls in the camera pass and three in the shadow
 * pass, each with its own textures and uniforms. Here every card of a construction is flattened onto one atlas and one
 * material (the bake the street's props use), and the cards that never move against each other are joined into one mesh.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PaperTextures } from './lib/paperkit-3d.js';
import { bakeCards, type Baked } from './props/bake.ts';
import { forgetGlow, registerGlow } from './glow.ts';

/** How `flattenCards` joins the cards it flattens. */
export interface FlattenOptions {
  /**
   * The node a card is rigid against: the cards that name the same node become one mesh under it. A card for which
   * this gives null stays a mesh of its own (a card on a hinge that is found by name later).
   */
  joinUnder?: (card: THREE.Mesh) => THREE.Object3D | null;
}

/** A sheet is at most this many pixels on a side where the cards are split over several (a phone's largest texture is 4096; a smaller sheet is sent to the GPU in less time). */
export const SHEET_PX = 2048;
/** The paper relief (normal scale) of a card once the game's material sweep has put it on paper (see `PaperMaterials.convert`). */
const SWEPT_RELIEF = 0.4;
/** The space between prints on a sheet, as the bake leaves it. */
const GUTTER_PX = 6;
/** The side of a landmark's glow sheet against its colour sheet: a sixteenth of the memory for its lit windows. */
const SHEET_GLOW_SCALE = 0.25;

/** Whether a mesh is a plain printed card, which the bake can put on a sheet: not a cut-out, not see-through, not two-sided, not coloured by its vertices. */
export function isPlainCard(mesh: THREE.Mesh): boolean {
  if (!mesh.geometry.getAttribute('uv') || !mesh.geometry.getAttribute('normal')) return false;
  return ([] as THREE.Material[]).concat(mesh.material).every((m) => {
    const l = m as THREE.MeshLambertMaterial;
    return l.isMeshLambertMaterial === true && !l.transparent && !(l.alphaTest > 0) && l.side === THREE.FrontSide && !l.vertexColors && !l.polygonOffset && l.visible;
  });
}

const cardsUnder = (root: THREE.Object3D): THREE.Mesh[] => {
  const cards: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && isPlainCard(o as THREE.Mesh)) cards.push(o as THREE.Mesh); });
  return cards;
};

/** The strongest glow among the cards' lit panes: what the sheet glows with until something else drives it. */
function glowOf(cards: readonly THREE.Mesh[]): number {
  let v = 0;
  for (const c of cards) for (const m of ([] as THREE.Material[]).concat(c.material)) { const l = m as THREE.MeshLambertMaterial; if (l.emissiveMap) v = Math.max(v, l.emissiveIntensity); }
  return v;
}

function bake(cards: THREE.Mesh[], paper: PaperTextures, width?: number, gutter?: number): Baked {
  const glow = glowOf(cards);
  const baked = bakeCards(cards, paper, { tintGlow: true, ...(width ? { width, gutter, glowScale: SHEET_GLOW_SCALE } : {}) });
  baked.geometry.dispose(); // the bake's own merge of everything: the callers here join the parts themselves
  baked.material.emissiveIntensity = glow;
  baked.material.normalScale.setScalar(SWEPT_RELIEF); // the relief the cards had: the game's sweep put every card's material on this
  return baked;
}

/** Kept beside the roots, not in `userData`: a clone copies `userData` by value, and a material is not a value. */
const flat = new WeakMap<THREE.Object3D, THREE.MeshLambertMaterial>();

/** The material a flattened construction is drawn with (undefined before `flattenCards`, and for its clones). */
export function flatMaterialOf(root: THREE.Object3D): THREE.MeshLambertMaterial | undefined {
  return flat.get(root);
}

/**
 * Flatten the cards under `root` in place. `root` must stand at the origin with no parent (a template, before it is
 * cloned). Clones made after this share the flattened geometry and the one material. A second call does nothing.
 * Gives the material of the sheet, or undefined when no mesh under `root` is a plain card.
 */
export function flattenCards(root: THREE.Object3D, paper: PaperTextures, opts: FlattenOptions = {}): THREE.MeshLambertMaterial | undefined {
  const done = flatMaterialOf(root);
  if (done) return done;
  root.updateMatrixWorld(true);
  const cards = cardsUnder(root);
  if (cards.length === 0) return undefined; // nothing here is a plain card: all of it is drawn as it was
  const baked = bake(cards, paper);
  const joined = new Map<THREE.Object3D, { cards: THREE.Mesh[]; parts: THREE.BufferGeometry[] }>();
  const inverse = new THREE.Matrix4(), rel = new THREE.Matrix4();
  cards.forEach((card, i) => {
    const part = baked.parts[i]!;
    const under = opts.joinUnder?.(card) ?? null;
    if (!under) {
      card.geometry = part.geometry;
      card.material = baked.material;
      return;
    }
    let group = joined.get(under);
    if (!group) { group = { cards: [], parts: [] }; joined.set(under, group); }
    rel.multiplyMatrices(inverse.copy(under.matrixWorld).invert(), card.matrixWorld);
    group.cards.push(card);
    group.parts.push(part.geometry.applyMatrix4(rel));
  });
  for (const [under, group] of joined) {
    const geometry = mergeGeometries(group.parts, false)!;
    for (const p of group.parts) p.dispose();
    const mesh = new THREE.Mesh(geometry, baked.material);
    mesh.name = `${under.name || 'cards'} sheet`;
    mesh.castShadow = group.cards.some((c) => c.castShadow);
    mesh.receiveShadow = group.cards.some((c) => c.receiveShadow);
    for (const c of group.cards) c.removeFromParent();
    under.add(mesh);
  }
  flat.set(root, baked.material);
  root.updateMatrixWorld(true);
  return baked.material;
}

/**
 * Join every card of a flattened construction (a clone of one, in the pose it will keep) into one mesh under `root`,
 * in place of the cards and their hinges. For a figure that never moves again: a seated driver.
 */
export function weldFlat(root: THREE.Object3D): THREE.Mesh | undefined {
  root.updateMatrixWorld(true);
  const cards: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) cards.push(o as THREE.Mesh); });
  const first = cards[0];
  if (!first || cards.some((c) => c.material !== first.material)) return undefined;
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert(), rel = new THREE.Matrix4();
  const parts = cards.map((c) => c.geometry.clone().applyMatrix4(rel.multiplyMatrices(inverse, c.matrixWorld)));
  const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, first.material);
  for (const p of parts) p.dispose();
  mesh.name = `${root.name || 'cards'} sheet`;
  mesh.castShadow = cards.some((c) => c.castShadow);
  mesh.receiveShadow = cards.some((c) => c.receiveShadow);
  root.clear();
  root.add(mesh);
  return mesh;
}

const sheetSide = (b: Baked): number => { const i = b.material.map!.image as { width: number; height: number }; return Math.max(i.width, i.height); };

/** The cards split into runs whose prints fit a sheet of `side` pixels, in the order they stand in. */
function runsOf(cards: THREE.Mesh[], paper: PaperTextures, side: number): THREE.Mesh[][] {
  const room = side * side * 0.72; // shelves leave some of a sheet empty
  const runs: THREE.Mesh[][] = [];
  let run: THREE.Mesh[] = [], seen = new Set<unknown>(), area = 0;
  for (const c of cards) {
    let add = 0;
    for (const m of ([] as THREE.Material[]).concat(c.material)) {
      const img = (m as THREE.MeshLambertMaterial).map?.image as { width: number; height: number } | undefined;
      if (!img || (m as THREE.MeshLambertMaterial).map === paper.map || seen.has(img)) continue;
      seen.add(img); add += (img.width + GUTTER_PX) * (img.height + GUTTER_PX);
    }
    if (run.length && area + add > room) { runs.push(run); run = []; seen = new Set(); area = 0; for (const m of ([] as THREE.Material[]).concat(c.material)) seen.add((m as THREE.MeshLambertMaterial).map?.image); }
    run.push(c); area += add;
  }
  if (run.length) runs.push(run);
  return runs;
}

/**
 * A construction that never moves (a landmark of hundreds of cards) as a few meshes: its plain cards are put on sheets
 * of at most `side` pixels and the cards of a sheet are joined into one mesh. `root` is left as it is (its cards keep
 * their places, names and marks for whatever reads them: the walk's collision, the perches); the group this returns
 * stands in the frame `root` stands in and is what is drawn. A mesh that is not a plain card is drawn as it was, by a
 * copy in the group. `root` must have no parent.
 */
export function sheetsOf(root: THREE.Object3D, paper: PaperTextures, side = SHEET_PX): THREE.Group {
  const steps = sheetSteps(root, paper, side);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

/**
 * `sheetsOf` a sheet at a time, with `pace` awaited between two sheets (a frame): a landmark of hundreds of cards is
 * some tens of milliseconds of drawing and joining, which must not land in one frame.
 */
export async function sheetsOfPaced(root: THREE.Object3D, paper: PaperTextures, pace: () => Promise<void>, side = SHEET_PX, gutter?: number): Promise<THREE.Group> {
  const steps = sheetSteps(root, paper, side, gutter);
  for (;;) { const s = steps.next(); if (s.done) return s.value; await pace(); }
}

/** The work of `sheetsOf`, stopping after each sheet. */
function* sheetSteps(root: THREE.Object3D, paper: PaperTextures, side: number, gutter?: number): Generator<void, THREE.Group> {
  root.updateMatrixWorld(true);
  const out = new THREE.Group(); out.name = 'sheets';
  const plain: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (isPlainCard(mesh)) { plain.push(mesh); return; }
    const copy = new THREE.Mesh(mesh.geometry, mesh.material);
    copy.name = mesh.name; copy.castShadow = mesh.castShadow; copy.receiveShadow = mesh.receiveShadow; copy.renderOrder = mesh.renderOrder;
    copy.userData = { ...mesh.userData }; // its marks too (a ground page is not counted as a standing card)
    copy.applyMatrix4(mesh.matrixWorld);
    copies.set(copy, new Set([paper.map, paper.normalMap]));
    for (const m of ([] as THREE.Material[]).concat(mesh.material)) { const n = (m as THREE.MeshLambertMaterial).normalMap; if (n && n !== paper.normalMap && n.source === paper.normalMap.source) n.userData.shared = true; }
    out.add(copy);
  });
  // cards that throw or take a shadow differently cannot share a mesh
  const kinds = new Map<number, THREE.Mesh[]>();
  for (const c of plain) { const k = (c.castShadow ? 1 : 0) | (c.receiveShadow ? 2 : 0); let l = kinds.get(k); if (!l) { l = []; kinds.set(k, l); } l.push(c); }
  function* lay(cards: THREE.Mesh[]): Generator<void, void> {
    const baked = bake(cards, paper, side, gutter);
    if (sheetSide(baked) > side && cards.length > 1) { // the shelves ran over: two sheets instead
      for (const p of baked.parts) p.geometry.dispose();
      for (const t of [baked.material.map, baked.material.emissiveMap]) if (t) { free(t.image); t.dispose(); }
      baked.material.dispose();
      const half = cards.length >> 1;
      yield* lay(cards.slice(0, half)); yield* lay(cards.slice(half));
      return;
    }
    const parts = baked.parts.map((p) => p.geometry.applyMatrix4(p.local));
    const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, baked.material);
    for (const p of parts) p.dispose();
    baked.material.userData.sheet = true;
    mesh.name = `sheet ${out.children.length}`;
    mesh.castShadow = cards[0]!.castShadow; mesh.receiveShadow = cards[0]!.receiveShadow;
    out.add(mesh);
    yield;
  }
  for (const cards of kinds.values()) for (const run of runsOf(cards, paper, side)) yield* lay(run);
  return out;
}

/** The copies in a group of sheets (the cards that are not plain), with the textures that are the shared paper's. */
const copies = new WeakMap<THREE.Object3D, ReadonlySet<THREE.Texture>>();

/** The textures of the copies under `root`, without the shared paper's. */
function pagesOf(root: THREE.Object3D): Map<THREE.Texture, THREE.Material> {
  const pages = new Map<THREE.Texture, THREE.Material>();
  root.traverse((o) => {
    const stock = copies.get(o);
    if (!stock) return;
    for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material)) {
      const l = m as THREE.MeshLambertMaterial;
      for (const t of [l.map, l.emissiveMap, l.normalMap]) if (t && !stock.has(t)) pages.set(t, m);
    }
  });
  return pages;
}

/** The GPU bytes, mipmaps included, of the own pictures of the cards that are not on a sheet (a site's ground page, its water). */
export function pageBytes(root: THREE.Object3D): number {
  let n = 0;
  for (const t of pagesOf(root).keys()) {
    const i = t.image as { width?: number; height?: number } | undefined;
    // a relief that is a copy of the paper's shares its picture, and its upload
    if (i?.width && !t.userData.shared) n += (i.width * i.height! * 4 * 4) / 3;
  }
  return n;
}

/** The GPU bytes, mipmaps included, of the sheets under `root`, bleed and empty shelf ends too. Before their first upload. */
export function sheetBytes(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
    if (!m?.userData?.sheet) return;
    for (const t of [m.map, m.emissiveMap]) if (t) { const i = t.image as { width: number; height: number }; n += (i.width * i.height * 4 * 4) / 3; }
  });
  return n;
}

/** Print the pages under `root` smaller: none keeps a side above `side` pixels. Before their first upload. */
export function shrinkPages(root: THREE.Object3D, side: number): void {
  for (const t of pagesOf(root).keys()) {
    const big = t.image as HTMLCanvasElement | undefined;
    if (!big?.getContext || Math.max(big.width, big.height) <= side || t.userData.shared) continue;
    const k = side / Math.max(big.width, big.height), small = document.createElement('canvas');
    small.width = Math.round(big.width * k); small.height = Math.round(big.height * k);
    small.getContext('2d')!.drawImage(big, 0, 0, small.width, small.height);
    free(big);
    t.image = small; t.needsUpdate = true;
  }
}

const NO_PRINT = new THREE.MeshBasicMaterial({ visible: false });

/** Give a canvas's memory back now: Safari counts it until the collector runs, which is long after. */
function free(image: unknown): void {
  const c = image as { width: number; height: number; getContext?: unknown } | null | undefined;
  if (c?.getContext) c.width = c.height = 1;
}

/** The pictures a mesh's materials print: their colour and glow maps. */
function printsOf(o: THREE.Object3D): unknown[] {
  return ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? []).flatMap((m) => {
    const l = m as THREE.MeshLambertMaterial;
    return [l.map?.image, l.emissiveMap?.image].filter(Boolean);
  });
}

/**
 * Let go of the prints of the plain cards under `root` (their pictures are on the sheets now): the cards keep their shape
 * and place, and their canvases are freed, except those that `paper` or a mesh under `drawn` still uses.
 */
export function stripPrints(root: THREE.Object3D, paper: PaperTextures, drawn: THREE.Object3D): void {
  const kept = new Set<unknown>([paper.map.image, paper.sheet, paper.normalMap.image]);
  drawn.traverse((o) => { for (const i of printsOf(o)) kept.add(i); });
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !isPlainCard(mesh)) return;
    for (const i of printsOf(mesh)) if (!kept.has(i)) free(i);
    mesh.material = NO_PRINT;
  });
}

/**
 * Free each sheet's canvas once it has been sent to the GPU, which then holds the only copy: a WebGL context that is lost
 * has nothing to send again, so whoever made the sheets makes them anew.
 */
export function freeSheetsAfterUpload(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
    if (!m || Array.isArray(m) || !m.userData.sheet) return;
    for (const t of [m.map, m.emissiveMap]) if (t) t.onUpdate = () => { free(t.image); t.onUpdate = null; };
  });
}

/** Free the sheets under `root` and the pages beside them (their textures and materials) when what they draw leaves the world. */
export function releaseSheets(root: THREE.Object3D): void {
  for (const [t, m] of pagesOf(root)) { t.dispose(); m.dispose(); }
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
    if (!m || Array.isArray(m) || !m.userData.sheet) return;
    m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose();
  });
}

/** One draw a card is the default (`?cards=one` says so too); `?cards=kit` keeps the kit's three material groups a card. */
export function cardsSetting(search: string): boolean {
  return new URLSearchParams(search).get('cards') !== 'kit';
}

/**
 * The card draws setting (owner decision 1 of #210, on by default since #523): whether the constructions that are still
 * printed as the kit builds them (the pigeons, the boats, the aircraft: three material groups a card, face, side and back,
 * so three draws in each pass) draw each card once. `?cards=kit` opts out and keeps the kit's print, to compare the two.
 * Read from the page's address when this module loads, before any of them is built; with no page it is on.
 */
export const CARD_DRAWS = { one: typeof location === 'undefined' || cardsSetting(location.search) };

/**
 * With `CARD_DRAWS.one`, flatten a template's cards in place (`flattenCards`: one sheet, one material, a draw a card; the
 * hinges, names and the cards' places are kept) and move its lit panes to the sheet's material. Without it, nothing.
 * `root` must stand at the origin with no parent, before it is cloned.
 */
export function oneDrawPerCard(root: THREE.Object3D, paper: PaperTextures): void {
  if (!CARD_DRAWS.one || flatMaterialOf(root)) return;
  forgetGlow(root);
  flattenCards(root, paper);
  registerGlow(root);
}
