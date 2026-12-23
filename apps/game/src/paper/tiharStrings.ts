/**
 * Tihar light strings as paper: one merged mesh per old-core tile, hung between its street poles. They rise like
 * everything else here: a string lies flat along the line between its poles' feet and stands up on that crease
 * (the building rise's flap spring: one overshoot, still by ~1 s), nearest tiles first; on unload it folds back down.
 * At night the bulbs' lit cores glow with the other practicals (the pane glow of the mood).
 */
import * as THREE from 'three';
import type { TileId } from '@ktm/geo';
import { tileOrigin } from '@ktm/geo';
import type { PaperTextures } from './lib/paperkit-3d.js';
import { glowingPaper } from './materials.ts';
import { bakeRiseCurves, CURVE_SECONDS, flapAt, type RiseCurves } from './buildings/rise.ts';
import { buildStringArrays, stringPairs, type Pole } from '../weather/strings.ts';
import { PRACTICALS } from './palette.ts';
import { propBaseY } from '../world/propPlacement.ts';
import type { LoadedTile } from '../world/TileLoader.ts';

/** Poles the cords tie to. */
const POLE_TYPES = new Set(['powerpole', 'streetlight']);
/** Seconds after the tile's buildings start before its strings begin to rise: the cords follow the walls they hang between. */
export const STRING_LAG_S = 0.35;

interface Entry {
  id: TileId; poles: Pole[]; zone: string | undefined;
  mesh?: THREE.Mesh; rise?: { value: number }; start: number;
}

/** The tiles that carry Tihar strings: the zone ids ending in `-core` (old-core, patan-core, bhaktapur-core, ...). */
export const isCoreZone = (zone: string | undefined): boolean => !!zone && zone.endsWith('-core');

export class TiharStrings {
  private entries = new Map<TileId, Entry>();
  private folded: { mesh: THREE.Mesh; rise: { value: number }; from: number; start: number; until: number }[] = [];
  private curves: RiseCurves = bakeRiseCurves();
  private enabled = false;
  private time = 0;
  readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, private paper: PaperTextures | null) {
    this.group.name = 'tihar-strings';
    scene.add(this.group);
  }

  /** Strings in frame (all the cords of the loaded old-core tiles), for the review notes. */
  get count(): number { let n = 0; for (const e of this.entries.values()) if (e.mesh) n++; return n; }
  get isOn(): boolean { return this.enabled; }

  /** Tihar season (or `?tihar=1`): build and raise the strings of the loaded core tiles; off folds them. */
  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    for (const e of this.entries.values()) { if (on) this.build(e); else this.fold(e); }
  }

  /** Take the tile's poles, at the height their cards stand, and hang its cords between them. */
  addTile(tile: Pick<LoadedTile, 'id' | 'props' | 'meta' | 'page'>): void {
    if (!tile.props || !isCoreZone(tile.meta.zone) || this.entries.has(tile.id)) return;
    const o = tileOrigin(tile.id);
    const poles = tile.props.props.filter((p) => POLE_TYPES.has(p.type)).map((p) => ({ x: o.x + p.x, y: propBaseY(tile.page, p.type, p.x, p.y, p.z), z: o.z + p.z }));
    const e: Entry = { id: tile.id, poles, zone: tile.meta.zone, start: this.time + STRING_LAG_S };
    this.entries.set(tile.id, e);
    if (this.enabled) this.build(e);
  }

  removeTile(id: TileId): void {
    const e = this.entries.get(id);
    if (!e) return;
    this.entries.delete(id);
    this.fold(e);
  }

  /** Back to the start of the rise clock (the capture hook's restart): every loaded tile raises its strings again. */
  rearm(): void {
    this.time = 0;
    for (const f of this.folded) this.dispose(f.mesh);
    this.folded = [];
    for (const e of this.entries.values()) { e.start = STRING_LAG_S; if (e.rise) e.rise.value = 0; }
  }

  update(time: number): void {
    this.time = time;
    for (const e of this.entries.values()) {
      if (!e.rise) continue;
      e.rise.value = flapAt(this.curves.rise, time - e.start, 0);
    }
    this.folded = this.folded.filter((f) => {
      f.rise.value = flapAt(this.curves.fold, time - f.from, f.start);
      if (time < f.until) return true;
      this.dispose(f.mesh);
      return false;
    });
  }

  private build(e: Entry): void {
    if (e.mesh || e.poles.length < 2) return;
    const specs = stringPairs(e.poles);
    if (specs.length === 0) return;
    const a = buildStringArrays(specs);
    const geo = new THREE.BufferGeometry();
    const lin = new THREE.Color();
    const colors = new Float32Array(a.color.length);
    for (let i = 0; i < a.color.length; i += 3) { lin.setRGB(a.color[i]!, a.color[i + 1]!, a.color[i + 2]!, THREE.SRGBColorSpace); colors[i] = lin.r; colors[i + 1] = lin.g; colors[i + 2] = lin.b; }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('_lamp', new THREE.Float32BufferAttribute(a.lamp, 1));
    geo.setAttribute('aOrigin', new THREE.Float32BufferAttribute(a.origin, 3));
    geo.setAttribute('aAxis', new THREE.Float32BufferAttribute(a.axis, 3));
    geo.setIndex(a.index);
    geo.computeVertexNormals();
    const rise = { value: 0 };
    const mat = this.material(rise);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `tihar:${e.id}`; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    this.group.add(mesh);
    e.mesh = mesh; e.rise = rise; e.start = Math.max(e.start, this.time + STRING_LAG_S);
  }

  /** A paper material whose bulbs' cores glow at night and whose strings turn about the line between their poles' feet. */
  private material(rise: { value: number }): THREE.Material {
    const m = glowingPaper(null, { vertexColors: true, attr: '_lamp', type: 'float', expr: '_lamp', color: PRACTICALS.tiharString, gain: 1.5, key: 'tihar-glow' });
    m.side = THREE.DoubleSide;
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      base.call(m, shader, renderer);
      shader.uniforms.uRise = rise;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aOrigin;\nattribute vec3 aAxis;\nuniform float uRise;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          // fold about the base line: p = 0 lies flat on the page, p = 1 hangs between the poles
          float tihAng = -(1.0 - uRise) * 1.5707963;
          vec3 tihRel = position - aOrigin;
          float tihC = cos(tihAng), tihS = sin(tihAng);
          vec3 tihRot = tihRel * tihC + cross(aAxis, tihRel) * tihS + aAxis * dot(aAxis, tihRel) * (1.0 - tihC);
          transformed = aOrigin + tihRot + vec3(0.0, 0.05 * (1.0 - uRise), 0.0);`);
    };
    m.customProgramCacheKey = () => 'paper-glow-tihar-hang';
    return m;
  }

  private fold(e: Entry): void {
    if (!e.mesh || !e.rise) return;
    this.folded.push({ mesh: e.mesh, rise: e.rise, from: this.time, start: e.rise.value, until: this.time + CURVE_SECONDS });
    e.mesh = undefined; e.rise = undefined;
  }

  private dispose(mesh: THREE.Mesh): void {
    this.group.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
}

