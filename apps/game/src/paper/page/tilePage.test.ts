import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASE_ELEVATION_M, HEIGHTMAP_N } from '@ktm/geo';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { drawMasks, type MaskImage } from './masks.ts';
import { buildPage } from './tilePage.ts';

vi.mock('./masks.ts', async (real) => { const m = await real<typeof import('./masks.ts')>(); return { ...m, drawMasks: vi.fn(m.drawMasks) }; });

const N = HEIGHTMAP_N;
const paper = { map: new THREE.Texture(), normalMap: new THREE.Texture(), sheet: {} } as unknown as PaperTextures;

/** A tile's heights: a valley floor, with a round hill on it when `hill` is set. */
function heights(hill: boolean): Float32Array {
  const h = new Float32Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const d = Math.hypot(r - N / 2, c - N / 2);
    h[r * N + c] = BASE_ELEVATION_M + 4 + (hill ? Math.max(0, 28 - d) * 6 : 0);
  }
  return h;
}

const build = (hill: boolean) => buildPage({ id: 'x01_y01', lod: 0, zone: 'valley', height: heights(hill), neighbour: () => undefined, tints: new Float32Array(N * N * 3).fill(0.5), paper });

describe('a tile page', () => {
  it('is one draw: the page and the hills on it are one mesh, and only the hills cast shadows', async () => {
    const page = await build(true);
    expect(page.relief.hasHill).toBe(true);
    const meshes: THREE.Mesh[] = [];
    page.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes).toHaveLength(1);
    const m = meshes[0]!;
    expect(m.castShadow).toBe(true);
    expect(m.customDepthMaterial).toBeDefined();
    const g = m.geometry, cast = g.getAttribute('aCast'), pos = g.getAttribute('position');
    expect(cast.count).toBe(pos.count);
    // the page's own vertices come first and do not cast; the hills' after them do
    expect(cast.getX(0)).toBe(0);
    const own = N * N + 4 * (N - 1); // the grid and its skirt
    expect(cast.getX(own - 1)).toBe(0);
    expect(cast.getX(own)).toBe(1);
    expect(cast.getX(pos.count - 1)).toBe(1);
    // every index lands on a vertex that exists, and the hills' triangles reach theirs
    const idx = g.getIndex()!;
    let max = 0, hillTris = 0;
    for (let i = 0; i < idx.count; i += 3) { max = Math.max(max, idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)); if (idx.getX(i) >= own) hillTris++; }
    expect(max).toBe(pos.count - 1);
    expect(hillTris).toBeGreaterThan(0);
    page.dispose();
  });

  it('hangs a skirt one step under every border point, facing out of the tile', async () => {
    const page = await build(false);
    const g = (page.group.children[0] as THREE.Mesh).geometry, pos = g.getAttribute('position'), idx = g.getIndex()!;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    let faces = 0;
    for (let i = 0; i < idx.count; i += 3) {
      if (Math.max(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)) < N * N) continue;
      a.fromBufferAttribute(pos, idx.getX(i)); b.fromBufferAttribute(pos, idx.getX(i + 1)); c.fromBufferAttribute(pos, idx.getX(i + 2));
      n.subVectors(b, a).cross(c.clone().sub(a));
      expect(n.dot(a.clone().add(b).add(c).divideScalar(3).setY(0).sub(new THREE.Vector3(400, 0, 400)))).toBeGreaterThan(0);
      faces++;
    }
    expect(faces).toBe(8 * (N - 1));
    for (let i = N * N; i < pos.count; i++) expect([pos.getX(i) % 800, pos.getZ(i) % 800]).toContain(0);
    page.dispose();
  });

  it('is one draw without hills too, and casts nothing', async () => {
    const page = await build(false);
    expect(page.relief.hasHill).toBe(false);
    const meshes: THREE.Mesh[] = [];
    page.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes).toHaveLength(1);
    expect(meshes[0]!.castShadow).toBe(false);
    expect(meshes[0]!.geometry.getAttribute('aCast')).toBeUndefined();
    page.dispose();
  });
});

describe('two pages that share a north-south border', () => {
  it('read the neighbour on the right side, so the hill and the sheet agree along the shared edge', async () => {
    // one hill just north of the border: tile A (grid j) has it in its neighbour j + 1 only
    const world = (rowsNorth: number) => Float32Array.from({ length: N * N }, (_, i) => {
      const x = (i % N) * 12.5, north = rowsNorth * 800 + (N - 1 - Math.floor(i / N)) * 12.5;
      return 1400 + Math.max(0, 60 - Math.hypot(x - 400, north - 830) / 3);
    });
    const tiles = [world(-1), world(0), world(1), world(2)];
    const at = (j: number) => buildPage({ id: 'x01_y01', lod: 0, zone: 'valley', height: tiles[j + 1]!, neighbour: (di, dj) => (di ? undefined : tiles[j + 1 + dj]), tints: new Float32Array(N * N * 3), paper });
    const south = await at(0), north = await at(1);
    let hill = 0;
    for (let c = 0; c < N; c++) {
      expect(south.relief.psi[c], `column ${c}`).toBeCloseTo(north.relief.psi[(N - 1) * N + c]!, 3);
      expect(south.relief.pageY[c], `column ${c}`).toBe(north.relief.pageY[(N - 1) * N + c]);
      if (south.relief.psi[c]! >= 0) hill++;
    }
    expect(hill).toBeGreaterThan(0);
    south.dispose(); north.dispose();
  });
});

describe('a tile page built in slices', () => {
  it('hands the frame back along the way and builds the same page', async () => {
    let pauses = 0;
    const slow = vi.spyOn(performance, 'now');
    let t = 0; slow.mockImplementation(() => (t += 3)); // every look at the clock costs 3 ms: each slice runs out at once
    const sliced = await buildPage({ id: 'x01_y01', lod: 0, zone: 'valley', height: heights(true), neighbour: () => undefined, tints: new Float32Array(N * N * 3).fill(0.5), paper, pause: async () => { pauses++; } });
    slow.mockRestore();
    const whole = await build(true);
    expect(pauses).toBeGreaterThan(3);
    const a = sliced.group.children[0] as THREE.Mesh, b = whole.group.children[0] as THREE.Mesh;
    expect(a.geometry.getAttribute('position').count).toBe(b.geometry.getAttribute('position').count);
    expect([...a.geometry.getAttribute('position').array.slice(0, 600)]).toEqual([...b.geometry.getAttribute('position').array.slice(0, 600)]);
    sliced.dispose(); whole.dispose();
  });
});

describe('the pictures of the masks', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** A page whose masks came from the worker as pictures, with its mask textures. */
  const printed = async (names: ('mask1' | 'mask2')[]) => {
    vi.stubGlobal('HTMLCanvasElement', class {});
    const close = { mask1: vi.fn(), mask2: vi.fn() };
    vi.mocked(drawMasks).mockResolvedValueOnce({ ms: 0, ...Object.fromEntries(names.map((n) => [n, { width: 4, height: 4, close: close[n] } as unknown as MaskImage])) });
    const page = await build(false), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: '', fragmentShader: '' };
    ((page.group.children[0] as THREE.Mesh).material as THREE.Material).onBeforeCompile(shader as never, undefined as never);
    return { page, close, textures: [shader.uniforms.uMask1!.value, shader.uniforms.uMask2!.value] as THREE.Texture[] };
  };

  it('are let go with a page that was never drawn', async () => {
    const { page, close } = await printed(['mask1', 'mask2']);
    expect(close.mask1).not.toHaveBeenCalled();
    page.dispose();
    expect(close.mask1).toHaveBeenCalledTimes(1);
    expect(close.mask2).toHaveBeenCalledTimes(1);
  });
  it('are let go one time where the page was drawn', async () => {
    const { page, close, textures } = await printed(['mask1', 'mask2']);
    for (const t of textures) t.onUpdate!(t); // the renderer's call after an upload
    page.dispose();
    expect(close.mask1).toHaveBeenCalledTimes(1);
    expect(close.mask2).toHaveBeenCalledTimes(1);
  });
  it('leave the black texel that all pages share alone', async () => {
    const { page, close, textures } = await printed(['mask1']), freed = vi.fn();
    textures[1]!.addEventListener('dispose', freed);
    page.dispose();
    expect(close.mask1).toHaveBeenCalledTimes(1);
    expect(freed).not.toHaveBeenCalled();
  });
});
