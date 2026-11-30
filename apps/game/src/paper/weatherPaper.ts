/**
 * Weather as paper. Rain is thin strokes of tissue falling slowly through the air around the camera's focus; mist is
 * pale layered sails (folding screens of printed card, stepped in value) standing between the rows, each rising on
 * its crease with the building flap and folding flat again when the mist thins or the hero walks away. Nothing here
 * is a fog colour over the frame: the far haze belongs to the lens (`paper/look.ts`).
 */
import * as THREE from 'three';
import { cloneMaterial, makeCard, type PaperTextures } from './lib/paperkit-3d.js';
import type { PaperMaterials } from './materials.ts';
import { bakeRiseCurves, CURVE_SECONDS, flapAt, type RiseCurves } from './buildings/rise.ts';
import { mistCellsNear, MIST_CLEAR_M, MIST_KEEP_OUT_M, MIST_RADIUS_M, RAIN_BOX, RAIN_MAX, rainStroke, type MistCell } from '../weather/placement.ts';
import type { WeatherLook } from '../weather/mapping.ts';
import type { Paint, Pt } from './kit.ts';

/** The inks of the sails: three pale values stepped about 10 % apart, a cool ridge and a warm one for the accent against the base. */
export const MIST_INK = { front: '#F1EBDC', mid: '#E4DCC9', back: '#D6CDB8', ridge: '#C7D2D4', warm: '#EBD8B4' } as const;
const LAYER_INKS = [MIST_INK.front, MIST_INK.mid, MIST_INK.back] as const;

/** Panel size and the screen's fold: three panels at ±22 deg make a sail ~6 m across. */
const PANEL_W = 2.3;
const FOLD_RAD = (22 * Math.PI) / 180;
const LAYER_GAP_M = 1.7;
const THICK_M = 0.05;

/** The outline of a panel: flat foot, straight sides, a scalloped top (the cut that makes it read as a sail, not a fence). */
export function panelOutline(w: number, h: number, scallops = 4): Pt[] {
  const pts: Pt[] = [[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.86]];
  const n = scallops * 5;
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = w / 2 - u * w, k = (u * scallops) % 1;
    pts.push([x, h * 0.86 + Math.sin(k * Math.PI) * h * 0.14]);
  }
  pts.push([-w / 2, h * 0.86]);
  return pts;
}

function panelPaint(w: number, h: number, ink: string, variant: number): Paint {
  return (P) => {
    P.fill(ink);
    // value steps: a lower band a step darker, a lit scallop crest, a cool ridge line, warm dust specks as the accent
    P.layer([[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.22], [-w / 2, h * 0.22]], MIST_INK.back, { depth: 0.3, lip: 0.5, shadow: 0.25 });
    P.layer([[-w / 2, h * 0.56], [w / 2, h * 0.56], [w / 2, h * 0.6], [-w / 2, h * 0.6]], MIST_INK.ridge, { depth: 0.25, lip: 0.4, shadow: 0.2 });
    P.layer((g) => {
      const n = 4 + (variant % 3);
      for (let i = 0; i < n; i++) { const cx = -w / 2 + ((i + 0.5) / n) * w, cy = h * (0.3 + 0.18 * ((i + variant) % 3)); g.beginPath(); g.ellipse(cx, cy, w * 0.07, h * 0.035, 0, 0, Math.PI * 2); g.fill(); }
    }, MIST_INK.warm, { depth: 0.3, lip: 0.6, shadow: 0.2 });
  };
}

interface Sail { cell: MistCell; root: THREE.Group; hinges: THREE.Group[][]; t0: number; dir: 'up' | 'down'; start: number[] }

export class WeatherPaper {
  readonly group = new THREE.Group();
  private rain?: THREE.InstancedMesh;
  private rainCount = 0;
  private sails = new Map<string, Sail>();
  private curves: RiseCurves = bakeRiseCurves();
  private templates = new Map<string, THREE.Mesh>();
  private look: Pick<WeatherLook, 'rain' | 'mist'> = { rain: 0, mist: 0 };
  private yaw = 0;
  private readonly _m = new THREE.Matrix4();
  private readonly _q = new THREE.Quaternion();
  private readonly _t = new THREE.Quaternion();
  private readonly _p = new THREE.Vector3();
  private readonly _s = new THREE.Vector3();
  private readonly _c = new THREE.Color();
  private readonly _d = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _z = new THREE.Vector3(0, 0, 1);

  constructor(scene: THREE.Scene, private mats: PaperMaterials, private paper: PaperTextures, private camera: THREE.Camera) {
    this.group.name = 'weather-paper';
    scene.add(this.group);
  }

  get rainStrokes(): number { return this.rainCount; }
  get sailCount(): number { return [...this.sails.values()].filter((s) => s.dir === 'up').length; }

  setLook(look: Pick<WeatherLook, 'rain' | 'mist'>): void { this.look = look; }

  /** Back to an empty sky at t = 0 (the capture hook's restart): the sails rise again from flat. */
  rearm(): void {
    for (const s of this.sails.values()) this.group.remove(s.root);
    this.sails.clear();
  }

  /** `time` is the simulated clock in seconds; `focus` the lens focus; `groundY(x, z)` the page height (undefined off the page). */
  update(time: number, focus: THREE.Vector3, groundY: (x: number, z: number) => number | undefined): void {
    this.updateRain(time, focus);
    this.updateMist(time, focus, groundY);
  }

  private updateRain(time: number, focus: THREE.Vector3): void {
    const n = Math.round(RAIN_MAX * this.look.rain);
    this.rainCount = n;
    if (n === 0 && !this.rain) return;
    if (!this.rain) this.rain = this.makeRain();
    const rain = this.rain;
    rain.visible = n > 0;
    rain.count = n; this.rainCount = n;
    if (n === 0) return;
    this.camera.getWorldDirection(this._d);
    this.yaw = Math.atan2(-this._d.x, -this._d.z);
    this._q.setFromAxisAngle(this._up, this.yaw);
    const base = focus.y - 1.2;
    for (let i = 0; i < n; i++) {
      const s = rainStroke(i, time, focus.x, focus.z);
      this._t.setFromAxisAngle(this._z, s.tilt);
      this._p.set(s.x, base + s.y, s.z);
      this._s.set(1, s.len, 1);
      rain.setMatrixAt(i, this._m.compose(this._p, this._t.premultiply(this._q), this._s));
    }
    rain.instanceMatrix.needsUpdate = true;
  }

  private makeRain(): THREE.InstancedMesh {
    const geo = new THREE.PlaneGeometry(0.05, 1);
    geo.translate(0, 0.5, 0);
    const mat = cloneMaterial(this.mats.matte('#F4EFE3', { uv: false, side: THREE.DoubleSide }));
    mat.transparent = true; mat.opacity = 0.78; mat.depthWrite = false;
    const mesh = new THREE.InstancedMesh(geo, mat, RAIN_MAX);
    mesh.name = 'rain';
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // two tissue inks: cream and a pale grey-blue, per stroke
    for (let i = 0; i < RAIN_MAX; i++) mesh.setColorAt(i, this._c.set(rainStroke(i, 0, 0, 0).pal > 0.5 ? '#FFFFFF' : '#CFD8DC'));
    mesh.instanceColor!.needsUpdate = true;
    this.group.add(mesh);
    return mesh;
  }

  private template(layer: number, variant: number, height: number): THREE.Mesh {
    const key = `${layer}:${variant}:${height.toFixed(1)}`;
    let m = this.templates.get(key);
    if (!m) {
      const h = height * (1 - layer * 0.14);
      m = makeCard(panelOutline(PANEL_W, h, 3 + (variant % 2)), {
        paint: panelPaint(PANEL_W, h, LAYER_INKS[layer]!, variant), paper: this.paper, thickness: THICK_M, edgeWidth: THICK_M * 1.1, seed: 700 + layer * 17 + variant,
        pxPerUnit: 30, effects: 0, back: 'mirror', contact: null, folds: ['bottom'],
      });
      this.templates.set(key, m);
    }
    return m;
  }

  private makeSail(cell: MistCell, y: number): Sail {
    const root = new THREE.Group();
    root.position.set(cell.x, y, cell.z);
    root.rotation.y = cell.yaw;
    const hinges: THREE.Group[][] = [];
    for (let layer = 0; layer < cell.layers; layer++) {
      const lg = new THREE.Group();
      lg.position.set(0, 0, -layer * LAYER_GAP_M);
      const row: THREE.Group[] = [];
      for (let k = -1; k <= 1; k++) {
        const panel = this.template(layer, (cell.seed + k + 3) % 4, cell.height).clone();
        // each panel turns about its own foot: the screen is a shallow V open to the viewer
        const pg = new THREE.Group();
        pg.position.set(k * (PANEL_W / 2) * (1 + Math.cos(FOLD_RAD)), 0, Math.abs(k) * (PANEL_W / 2) * Math.sin(FOLD_RAD));
        pg.rotation.y = -k * FOLD_RAD;
        const hg = new THREE.Group();
        hg.add(panel); pg.add(hg); lg.add(pg);
        row.push(hg);
      }
      root.add(lg);
      hinges.push(row);
    }
    this.group.add(root);
    return { cell, root, hinges, t0: 0, dir: 'up', start: hinges.map(() => 0) };
  }

  private updateMist(time: number, focus: THREE.Vector3, groundY: (x: number, z: number) => number | undefined): void {
    const near = mistCellsNear(focus.x, focus.z, this.look.mist, MIST_RADIUS_M);
    const keep = new Set(mistCellsNear(focus.x, focus.z, this.look.mist, MIST_RADIUS_M + 12).map((c) => c.key));
    const nearKeys = new Set(near.map((c) => c.key));
    for (const c of near) {
      if (this.sails.has(c.key) || Math.hypot(c.x - focus.x, c.z - focus.z) < MIST_CLEAR_M) continue;
      const y = groundY(c.x, c.z);
      if (y === undefined) continue;
      const s = this.makeSail(c, y);
      s.t0 = time; s.dir = 'up';
      this.apply(s, time);
      this.sails.set(c.key, s);
    }
    for (const [key, s] of this.sails) {
      const away = Math.hypot(s.cell.x - focus.x, s.cell.z - focus.z);
      const wanted = keep.has(key) && (s.dir === 'up' ? away > MIST_KEEP_OUT_M : away > MIST_CLEAR_M);
      if (!wanted && s.dir === 'up') { s.start = s.hinges.map((_, i) => this.p(s, i, time)); s.dir = 'down'; s.t0 = time; }
      else if (wanted && s.dir === 'down' && (nearKeys.has(key) || keep.has(key))) { s.start = s.hinges.map((_, i) => this.p(s, i, time)); s.dir = 'up'; s.t0 = time; }
      this.apply(s, time);
      if (s.dir === 'down' && time - s.t0 > CURVE_SECONDS + s.hinges.length * 0.07) { this.group.remove(s.root); this.sails.delete(key); }
    }
  }

  /** The flap of layer i at `time`: the front layer first, 0.07 s apart, the exact reverse on the way down. */
  private p(s: Sail, i: number, time: number): number {
    const delay = (s.dir === 'up' ? i : s.hinges.length - 1 - i) * 0.07;
    return flapAt(s.dir === 'up' ? this.curves.rise : this.curves.fold, time - s.t0 - delay, s.start[i] ?? 0);
  }

  private apply(s: Sail, time: number): void {
    s.hinges.forEach((row, i) => { const a = -(1 - this.p(s, i, time)) * (Math.PI / 2); for (const h of row) h.rotation.x = a; });
  }
}
