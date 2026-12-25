/**
 * Stand-ins for the paper landmarks a phone does not build (too far): the tiles leave out the buildings under a landmark, so
 * without these the ground there is bare. Simple coloured masses from the recipe (storeys and roofs, dome and spire, walls),
 * all in one mesh.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PaperRecipe, type EnsemblePart } from '@ktm/schema';
import { pagodaTiers } from '../paper/landmarks/geometry.ts';

const BRICK = '#a5513a', TILE = '#7a3b2e', WHITE = '#ece5d4', GILT = '#c99a3a', STONE = '#9a9186';
/** The lowest mass of a piece reaches under the ground, so that a slope shows no gap (m). */
const SINK_M = 3;

/** The masses of one landmark in its own frame (metres, y = 0 at the anchor), or undefined where it has none (a lake). */
export function standInGeometry(recipeJson: unknown, groundAt: (x: number, z: number) => number = () => 0): THREE.BufferGeometry | undefined {
  const parsed = PaperRecipe.safeParse(recipeJson);
  if (!parsed.success) return undefined;
  const recipe = parsed.data, S = recipe.scale, out: THREE.BufferGeometry[] = [];
  const base = recipe.site.kind === 'terrace' ? recipe.site.height ?? 0 : 0;
  const parts = recipe.kit === 'ensemble' ? recipe.params.parts
    : [{ kit: recipe.kit, params: recipe.params, at: [0, 0], yawDeg: recipe.yawDeg, scale: 1 } as unknown as EnsemblePart];
  for (const part of parts) {
    const fit = 'ground' in part && part.ground === 'fit';
    const y0 = (fit ? groundAt(part.at[0], part.at[1]) : part.kit === 'plinth' ? 0 : base) + (part.baseY ?? 0);
    const sink = part.baseY ? 0 : SINK_M;
    const m = new THREE.Matrix4().makeRotationY(-part.yawDeg * Math.PI / 180).setPosition(part.at[0], y0, part.at[1]);
    m.scale(new THREE.Vector3(part.scale, part.scale, part.scale));
    const add = (g: THREE.BufferGeometry, color: string) => {
      const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      out.push(g.applyMatrix4(m));
    };
    /** A box from `lo` to `hi`; one that starts at 0 is sunk. */
    const box = (w: number, d: number, lo: number, hi: number, color: string) => {
      const from = lo === 0 ? -sink : lo;
      add(new THREE.BoxGeometry(w, hi - from, d).translate(0, (from + hi) / 2, 0), color);
    };
    /** A four-sided roof or tower from a `w0` x `d0` foot to a `w1` x `d1` top. */
    const taper = (w0: number, d0: number, w1: number, lo: number, hi: number, color: string) => {
      const g = new THREE.CylinderGeometry(w1 / w0 * Math.SQRT1_2, Math.SQRT1_2, hi - lo, 4, 1).rotateY(Math.PI / 4);
      add(g.scale(w0, 1, d0).translate(0, (lo + hi) / 2, 0), color);
    };
    /** The square steps under a tower, from the ground; returns the height of the top. */
    const podium = (w: number, d: number, p: { levels: number; rise: number; grow: number } | undefined) => {
      for (let i = 0; p && i < p.levels; i++) {
        const extra = 2 * p.grow * S * (p.levels - i);
        box(w + extra, d + extra, i * p.rise * S, (i + 1) * p.rise * S, BRICK);
      }
      return p ? p.levels * p.rise * S : 0;
    };
    if (part.kit === 'pagoda') {
      const p = part.params, w = p.width * S, d = (p.depth ?? p.width) * S;
      const y = podium(w, d, p.podium);
      const tiers = pagodaTiers(w, d, p.tiers, p.storeyHeight * S, p.taper, p.shrink, p.overhang * S);
      for (const t of tiers) {
        box(t.w, t.d, y + t.baseY, y + t.roofY, BRICK);
        taper(t.eaveW, t.eaveD, t.eaveW * 0.5, y + t.roofY, y + t.topY, p.gilt ? GILT : TILE);
      }
      const top = y + tiers[tiers.length - 1]!.topY;
      taper(0.8, 0.8, 0.05, top, top + p.finial * S, GILT);
    } else if (part.kit === 'stupa') {
      const p = part.params, r = p.radius * S;
      let y = 0;
      for (let i = 0; p.plinth && i < p.plinth.levels; i++, y += p.plinth.rise * S) {
        const side = 2 * p.plinth.halfWidth * S * (1 - i * 0.12);
        box(side, side, y, y + p.plinth.rise * S, WHITE);
      }
      const drum = p.drumHeight * S, dome = p.domeHeight * S, hm = p.harmika * S;
      if (drum > 0) add(new THREE.CylinderGeometry(r, r, drum + (y ? 0 : sink), 12).translate(0, y + drum / 2 - (y ? 0 : sink / 2), 0), WHITE);
      y += drum;
      add(new THREE.SphereGeometry(r, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, dome / r, 1).translate(0, y, 0), WHITE);
      y += dome * 0.84;
      box(hm, hm, y, y + hm, GILT);
      taper(hm, hm, hm * 0.15, y + hm, y + hm + p.spireHeight * S, GILT);
    } else if (part.kit === 'shikhara') {
      const p = part.params, w = p.width * S;
      let y = podium(w, w, p.podium);
      if (p.storeys) { box(w, w, y, y + p.storeys.count * p.storeys.height * S, BRICK); y += p.storeys.count * p.storeys.height * S; }
      if (y === 0) box(w, w, 0, 0.1, STONE);
      taper(w * 0.85, w * 0.85, w * 0.25, y, y + p.height * S, p.gilt ? GILT : BRICK);
    } else if (part.kit === 'facade') {
      const p = part.params, h = p.storeys * p.storeyHeight * S;
      box(p.length * S, p.depth * S, 0, h, p.plaster === 'brick' ? BRICK : WHITE);
      box(p.length * S + 0.4, p.depth * S + 0.4, h, h + 0.3, TILE);
    } else if (part.kit === 'column') {
      box(0.6, 0.6, 0, part.params.height, STONE);
    }
    // a stair is low and a lion small: neither is seen from the distance a stand-in is seen at
  }
  if (!out.length) return undefined;
  const merged = mergeGeometries(out);
  for (const g of out) g.dispose();
  return merged;
}

/** The one mesh of all the stand-ins now shown. */
export class StandInMesh {
  private mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  private shown = '';
  constructor(scene: THREE.Scene) {
    this.mesh.name = 'hero-stand-ins';
    this.mesh.userData.noSweep = true;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Show these, each already in the world's frame. Merges again only when the set of names changes. */
  show(parts: ReadonlyMap<string, THREE.BufferGeometry>): void {
    const names = [...parts.keys()].sort().join();
    if (names === this.shown) return;
    this.shown = names;
    this.mesh.geometry.dispose();
    this.mesh.visible = parts.size > 0;
    this.mesh.geometry = parts.size ? mergeGeometries([...parts.values()]) : new THREE.BufferGeometry();
  }
}
