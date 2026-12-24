/** Checks the flattening of paper cards onto shared sheets: the draws, the joins, the glow print and the sheets of a still construction. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installCanvas } from './buildings/testing.ts';
import { CARD_DRAWS, cardsSetting, flatMaterialOf, flattenCards, freeSheetsAfterUpload, isPlainCard, oneDrawPerCard, pageBytes, releaseSheets, sheetsOf, shrinkPages, sheetsOfPaced, stripPrints } from './flatten.ts';
import { makeCard, paperTextures, type PaperTextures } from './lib/paperkit-3d.js';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

type Pt = [number, number];
const square: Pt[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
const card = (seed: number, glowColor?: string): THREE.Mesh => makeCard(square, {
  paper, seed, back: 'mirror', pxPerUnit: 32,
  paint: (P: { fill(c: string): void; glow(f: (g: CanvasRenderingContext2D) => void): void }) => { P.fill('#b04030'); if (glowColor) P.glow((g) => g.fillRect(0.2, 0.2, 0.6, 0.6)); },
  ...(glowColor ? { glowColor } : {}),
} as never);

/** A body of two fixed cards and a wheel card on a hinge. */
function construction(): { root: THREE.Group; body: THREE.Group; wheel: THREE.Mesh } {
  const root = new THREE.Group(), body = new THREE.Group(), hinge = new THREE.Group();
  body.name = 'body'; body.position.set(0, 1, 0);
  const a = card(1), b = card(2);
  b.position.set(2, 0, 0); b.rotation.y = Math.PI / 2;
  body.add(a, b);
  hinge.name = 'hinge'; hinge.position.set(0, 0, 3);
  const wheel = card(3); wheel.name = 'wheel';
  hinge.add(wheel);
  root.add(body, hinge);
  return { root, body, wheel };
}

const meshes = (r: THREE.Object3D): THREE.Mesh[] => { const l: THREE.Mesh[] = []; r.traverse((o) => { if ((o as THREE.Mesh).isMesh) l.push(o as THREE.Mesh); }); return l; };
const draws = (r: THREE.Object3D): number => meshes(r).reduce((n, m) => n + (Array.isArray(m.material) ? Math.max(1, m.geometry.groups.length) : 1), 0);
const bounds = (r: THREE.Object3D): THREE.Box3 => { r.updateMatrixWorld(true); return new THREE.Box3().setFromObject(r); };

describe('flattenCards', () => {
  it('draws each card once, with one material for the whole construction', () => {
    const { root } = construction();
    expect(draws(root)).toBe(9);
    const material = flattenCards(root, paper);
    expect(draws(root)).toBe(3);
    for (const m of meshes(root)) expect(m.material).toBe(material);
    expect(flatMaterialOf(root)).toBe(material);
  });

  it('joins the cards that are rigid against one node into one mesh and leaves a hinged card where it was', () => {
    const { root, body, wheel } = construction();
    const before = bounds(root);
    flattenCards(root, paper, { joinUnder: (c) => (c.parent === body ? body : null) });
    expect(meshes(body).length).toBe(1);
    expect(meshes(root).length).toBe(2);
    expect(wheel.parent?.name).toBe('hinge');
    const after = bounds(root);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-5);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-5);
  });

  it('keeps the shadow flags and gives every vertex a place on the atlas', () => {
    const { root, body } = construction();
    flattenCards(root, paper, { joinUnder: (c) => (c.parent === body ? body : null) });
    for (const m of meshes(root)) {
      expect(m.castShadow).toBe(true);
      expect(m.receiveShadow).toBe(true);
      const uv = m.geometry.getAttribute('uv').array as Float32Array;
      for (const v of uv) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      expect(m.geometry.getAttribute('color')).toBeDefined();
      expect(m.geometry.getAttribute('uv1')).toBeDefined();
    }
  });

  it('prints each lit pane in its own glow colour', () => {
    const root = new THREE.Group();
    const warm = card(4, '#ffd27a'), blue = card(5, '#0000ff');
    blue.position.x = 2;
    root.add(warm, blue);
    const material = flattenCards(root, paper)!;
    expect(material.emissiveMap).toBeTruthy();
    expect(material.emissive.getHexString()).toBe('ffffff');
    const c = material.emissiveMap!.image as { width: number; height: number; getContext(k: '2d'): CanvasRenderingContext2D };
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let blues = 0, warms = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 2]! > 200 && px[i]! < 30 && px[i + 1]! < 30) blues++;
      if (px[i]! > 200 && px[i + 1]! > 150 && px[i + 2]! < 160 && px[i + 2]! > 60) warms++;
    }
    expect(blues).toBeGreaterThan(20);
    expect(warms).toBeGreaterThan(20);
  });

  it('does nothing the second time, and clones share the flattened sheet', () => {
    const { root } = construction();
    const material = flattenCards(root, paper);
    expect(flattenCards(root, paper)).toBe(material);
    const a = meshes(root.clone(true)), b = meshes(root.clone(true));
    a.forEach((m, i) => { expect(m.geometry).toBe(b[i]!.geometry); expect(m.material).toBe(material); });
  });

  it('leaves a cut-out alone', () => {
    const root = new THREE.Group();
    const plain = card(6), cut = card(7);
    for (const m of cut.material as THREE.Material[]) m.alphaTest = 0.5;
    root.add(plain, cut);
    expect(isPlainCard(plain)).toBe(true);
    expect(isPlainCard(cut)).toBe(false);
    const material = flattenCards(root, paper);
    expect(plain.material).toBe(material);
    expect(Array.isArray(cut.material)).toBe(true);
  });
});

describe('flattenCards with nothing to flatten', () => {
  it('leaves a construction with no plain card as it was', () => {
    const root = new THREE.Group();
    const cut = card(8);
    for (const m of cut.material as THREE.Material[]) m.alphaTest = 0.5;
    root.add(cut);
    expect(flattenCards(root, paper)).toBeUndefined();
    expect(Array.isArray(cut.material)).toBe(true);
  });
});

describe('sheetsOf', () => {
  /** Rows of cards on a plinth group, one of them a cut-out. */
  const many = (n: number): THREE.Group => {
    const root = new THREE.Group(); root.name = 'landmark';
    for (let i = 0; i < n; i++) { const c = card(20 + i); c.name = `card ${i}`; c.position.set(i * 1.5, 0, (i % 3) * 2); c.rotation.y = i * 0.3; root.add(c); }
    return root;
  };

  it('draws a still construction as one mesh for each sheet and leaves the construction itself as it was', () => {
    const root = many(12);
    const names = meshes(root).map((m) => m.name);
    const before = bounds(root);
    const sheets = sheetsOf(root, paper);
    expect(meshes(sheets).length).toBe(1);
    expect(draws(sheets)).toBe(1);
    expect(meshes(root).map((m) => m.name)).toEqual(names);
    for (const m of meshes(root)) expect(Array.isArray(m.material)).toBe(true);
    const after = bounds(sheets);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-4);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-4);
  });

  it('splits the cards over several sheets, none larger than the limit', () => {
    const root = many(12); // 32 px prints: a 96 px sheet holds a few
    const sheets = sheetsOf(root, paper, 96);
    const list = meshes(sheets);
    expect(list.length).toBeGreaterThan(1);
    for (const m of list) {
      const img = (m.material as THREE.MeshLambertMaterial).map!.image as { width: number; height: number };
      expect(Math.max(img.width, img.height)).toBeLessThanOrEqual(96);
    }
    const tris = (l: THREE.Mesh[]) => l.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3, 0);
    expect(tris(list)).toBe(tris(meshes(root)));
  });

  it('draws what is not a plain card as it was, and keeps apart the cards that throw no shadow', () => {
    const root = many(4);
    const cut = card(40); cut.name = 'page'; cut.position.set(0, 0, 9);
    for (const m of cut.material as THREE.Material[]) m.alphaTest = 0.5;
    cut.userData.ground = true;
    const flag = card(41); flag.castShadow = false; flag.position.set(3, 0, 9);
    root.add(cut, flag);
    const sheets = sheetsOf(root, paper);
    const page = sheets.getObjectByName('page') as THREE.Mesh;
    expect(page.material).toBe(cut.material);
    expect(page.position.z).toBeCloseTo(9, 6);
    // the marks of the mesh go with its copy (the count of standing cards leaves a ground page out by its mark)
    expect(page.userData.ground).toBe(true);
    const rest = meshes(sheets).filter((m) => m !== page);
    expect(rest.length).toBe(2);
    expect(rest.filter((m) => !m.castShadow).length).toBe(1);
  });

  it('paced, makes the same sheets with a pause after each', async () => {
    let pauses = 0;
    const paced = await sheetsOfPaced(many(12), paper, async () => { pauses++; }, 96);
    const all = sheetsOf(many(12), paper, 96);
    expect(meshes(paced).length).toBe(meshes(all).length);
    expect(pauses).toBe(meshes(all).length);
  });
});

describe('oneDrawPerCard (one draw a card, on by default; ?cards=kit opts out, owner decision 1 of #210, #523)', () => {
  it('is on by default and with cards=one, off only with cards=kit', () => {
    expect(cardsSetting('')).toBe(true);
    expect(cardsSetting('?t=12:00&weather=clear')).toBe(true);
    expect(cardsSetting('?cards=one&t=12:00')).toBe(true);
    expect(cardsSetting('?cards=kit')).toBe(false);
    expect(cardsSetting('?t=12:00&cards=kit')).toBe(false);
  });

  it('is on when this module loads without a page (the default)', () => {
    expect(CARD_DRAWS.one).toBe(true);
  });

  it('leaves the cards as the kit prints them with ?cards=kit', () => {
    const { root } = construction();
    const before = draws(root);
    CARD_DRAWS.one = false;
    try { oneDrawPerCard(root, paper); } finally { CARD_DRAWS.one = true; }
    expect(draws(root)).toBe(before);
    expect(before).toBe(9); // three cards, three material groups each
    expect(flatMaterialOf(root)).toBeUndefined();
  });

  it('draws each card once, every card on one sheet, by default, and keeps the hinges and names', () => {
    const { root, wheel } = construction();
    oneDrawPerCard(root, paper);
    expect(draws(root)).toBe(3);
    const mats = new Set(meshes(root).map((m) => m.material));
    expect(mats.size).toBe(1);
    expect(root.getObjectByName('wheel')).toBe(wheel); // a rig that found its parts by name still finds them
    expect(wheel.parent?.name).toBe('hinge');
  });
});

describe('the memory of a still construction', () => {
  const images = (r: THREE.Object3D): { width: number }[] => meshes(r).flatMap((m) => ([] as THREE.Material[]).concat(m.material).flatMap((x) => { const l = x as THREE.MeshLambertMaterial; return [l.map?.image, l.emissiveMap?.image].filter(Boolean) as { width: number }[]; }));

  it('frees the cards\' canvases once they are on the sheets, and keeps the paper\'s', () => {
    const root = new THREE.Group(); root.add(card(1, '#ffc45a'), card(2));
    const prints = images(root).filter((i) => i !== paper.map.image);
    const sheets = sheetsOf(root, paper);
    stripPrints(root, paper, sheets);
    expect(prints.filter((i) => i.width > 1)).toEqual([]);
    expect((paper.map.image as { width: number }).width).toBeGreaterThan(1);
    expect(images(sheets).every((i) => i.width > 1)).toBe(true);
  });

  it('prints the glow at a quarter of the side, and frees each sheet once it is uploaded', () => {
    const root = new THREE.Group(); root.add(card(1, '#ffc45a'));
    const sheets = sheetsOf(root, paper);
    const m = meshes(sheets)[0]!.material as THREE.MeshLambertMaterial;
    const map = m.map!, glow = m.emissiveMap!;
    const side = (t: THREE.Texture) => (t.image as { width: number }).width;
    expect(side(glow)).toBe(Math.ceil(side(map) / 4));
    freeSheetsAfterUpload(sheets);
    for (const t of [map, glow]) { t.onUpdate!(t); expect(side(t)).toBe(1); }
  });
});

describe('a page that is not a plain card', () => {
  /** A card beside a ground page with its own print on the shared paper's relief. */
  const site = () => {
    const root = new THREE.Group(), tex = new THREE.CanvasTexture(new OffscreenCanvas(2048, 1024) as unknown as HTMLCanvasElement);
    const page = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshLambertMaterial({ map: tex, normalMap: paper.normalMap, alphaTest: 0.5 }));
    root.add(card(1), page);
    return { root, tex, mat: page.material };
  };

  it('has its textures freed with the sheets, but never the shared paper', () => {
    const live = new Set<object>(), watch = (o: THREE.Texture | THREE.Material) => { live.add(o); (o as THREE.Material).addEventListener('dispose', () => live.delete(o)); };
    let stock = 0;
    const gone = () => { stock++; };
    paper.normalMap.addEventListener('dispose', gone);
    for (let i = 0; i < 3; i++) { // printed again and again, then removed
      const { root, tex, mat } = site();
      const sheets = sheetsOf(root, paper);
      watch(tex); watch(mat);
      releaseSheets(sheets);
    }
    paper.normalMap.removeEventListener('dispose', gone);
    expect([live.size, stock]).toEqual([0, 0]);
  });

  it('is printed smaller where asked, and counted', () => {
    const { root, tex } = site(), sheets = sheetsOf(root, paper);
    const full = pageBytes(sheets);
    expect(full).toBeGreaterThanOrEqual(2048 * 1024 * 4);
    vi.stubGlobal('document', { createElement: () => new OffscreenCanvas(1, 1) });
    shrinkPages(sheets, 1024);
    vi.unstubAllGlobals();
    expect([(tex.image as { width: number }).width, (tex.image as { height: number }).height]).toEqual([1024, 512]);
    expect(pageBytes(sheets)).toBe(full / 4);
    releaseSheets(sheets);
  });
});
