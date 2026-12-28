/**
 * Tribhuvan International as a built place: the aerodrome, runway 02/20, taxiways and aprons printed on the page from
 * the OpenStreetMap aero features (tia.json), the two terminals and the control tower as folded cards that rise.
 *
 * Every sheet is a layer of printed card draped on the terrain a few centimetres above it: airfield turf, then apron
 * concrete (with its panel joints), taxiways, the runway and its cream markings; each sheet has its thin dark cut edge.
 * The terminals and the tower are prism folds on their OSM footprints, printed with glazing (lit at night), eaves and a
 * ribbed roof; they unfold on springs, staggered from the player outward.
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M } from '@ktm/geo';
import { FlapSpring } from '../paper/lib/paper-motion.js';
import * as kit3d from '../paper/lib/paperkit-3d.js';
import { paperMaterial, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { registerGlow } from '../paper/glow.ts';
import { type PaperMaterials } from '../paper/materials.ts';
import { groundPaper } from './groundPaper.ts';
import { PALETTE } from '../paper/palette.ts';
import type { Paint, Print } from '../paper/kit.ts';
import type { HeightFn } from './airGeometry.ts';
import { AERODROME_ELEVATION_M, buildSheets, LIFT, type Sheet, type TerrainTile } from './airfieldMesh.ts';
import { layInWorker, sheetsWorkerAvailable } from './airfieldSheets.ts';
import { buildTerminalPieces } from './terminals.ts';
import { prints } from '../paper/prints/service.ts';
import { releasePrints, type PrintRecord } from '../paper/prints/replay.ts';
import { markPaper } from './paperPlane.ts';
import { freezeStatic, thaw } from '../render/frozen.ts';
import { airfieldCentre, foldFootprint, pointInRing, runwayEnds, TIA, type TiaData } from './tia.ts';

type Pt = [number, number];
const prismFold = (kit3d as unknown as { prismFold(fp: Pt[], opts: Record<string, unknown>): THREE.Group }).prismFold;

export { AERODROME_ELEVATION_M };
/** The airfield is built once the player is within this distance of its edge (the terrain rings reach ~4 km). */
export const BUILD_RANGE_M = 3000;
/** Added to the aerodrome's radius when the field is tested against the view: the ground's rise and fall under it, the tower, a long shadow (m). */
export const CULL_MARGIN_M = 600;
/** The airfield's prints leave the GPU when none of it has been in view for this long (s). */
export const UNSEEN_FREE_S = 10;
/** The same where memory is short (s): the prints are about 60 MB, and a player who looks round fast is at the next heavy place within ten seconds. */
export const SHORT_FREE_S = 3;

const COLORS = {
  turf: '#C4BE94',          // GROUND_BY_COVER.grass: the airfield's mown turf
  apron: PALETTE.rcc,       // unfinished concrete
  taxiway: PALETTE.road,    // the road strip's warm grey
  runway: '#706C69',        // darker asphalt (a step under the road strip)
  line: PALETTE.plaster,    // cream markings
  centreline: PALETTE.marigold,
  edge: PALETTE.cutEdge,
};

const rectPts = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

const segDist = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};

/** How far above the terrain the printed sheet under (x, z) lies: the runway, a taxiway, an apron, or the turf. */
export function sheetLift(x: number, z: number, d: TiaData = TIA): number {
  const p: Pt = [x, z], rl = d.runway.line;
  for (let i = 0; i + 1 < rl.length; i++) if (segDist(p, rl[i]!, rl[i + 1]!) <= d.runway.width / 2) return LIFT.runway;
  for (const t of d.taxiways) for (let i = 0; i + 1 < t.line.length; i++) if (segDist(p, t.line[i]!, t.line[i + 1]!) <= t.width / 2) return LIFT.taxiway;
  if (d.aprons.some((a) => pointInRing(p, a.ring))) return LIFT.apron;
  return pointInRing(p, d.aerodrome) ? LIFT.turf : 0;
}

/** Concrete with panel joints: the page's grain plus a faint grid of seams every 14 m, turned to the runway's heading. */
function apronMaterial(paper: PaperTextures, headingRad: number): THREE.MeshLambertMaterial {
  const m = groundPaper(paper, { color: COLORS.apron, key: 'apron' });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{
  float ca = ${Math.cos(headingRad).toFixed(5)}, sa = ${Math.sin(headingRad).toFixed(5)};
  vec2 q = vec2( ca * vGP.x - sa * vGP.z, sa * vGP.x + ca * vGP.z ) / 14.0;
  vec2 d = min( fract( q ), 1.0 - fract( q ) );
  float seam = 1.0 - smoothstep( 0.004, 0.013, min( d.x, d.y ) );
  diffuseColor.rgb *= 1.0 - 0.16 * seam;
}`);
  };
  m.customProgramCacheKey = () => 'paper-ground-apron';
  return m;
}

/** The runway numerals as one transparent print: '20' and '02', cream on nothing. */
function numeralsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  return new THREE.CanvasTexture(c);
}
function drawNumerals(tex: THREE.CanvasTexture, label: string): void {
  const c = tex.image as HTMLCanvasElement, g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = COLORS.line; g.font = '700 150px "Trebuchet MS", "Gill Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, c.width / 2, c.height / 2 + 6);
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
}

const solid = (color: string, accent?: string): Paint => (P: Print) => {
  P.fill(color);
  if (accent) P.layer(rectPts(P.box.x0, P.box.y0, P.box.x1, P.box.y0 + (P.box.y1 - P.box.y0) * 0.12), accent, { depth: 0.5 });
  P.felt(0.22);
};

interface Riser { group: THREE.Group; fold: (p: number) => void; spring: FlapSpring; delay: number; at: number; /** The piece stands and its spring is at rest: its hinges are not set again. */ stood: boolean }

export class Airfield {
  readonly group = new THREE.Group();
  private sheets = new THREE.Group();
  private risers: Riser[] = [];
  private numerals: THREE.CanvasTexture[] = [];
  private builtFor = -1;
  private clock = 0;
  private readonly centre = airfieldCentre();
  private readonly apron: THREE.MeshLambertMaterial;
  private readonly mats: Record<string, THREE.Material>;
  private riseFrom = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly materials: PaperMaterials, private readonly paper: PaperTextures, private readonly data: TiaData = TIA) {
    this.group.name = 'airfield';
    this.group.add(this.sheets);
    scene.add(this.group);
    const { headingDeg } = runwayEnds(data);
    this.apron = apronMaterial(paper, (headingDeg * Math.PI) / 180);
    // Every sheet is drawn over the page and over the sheets under it by a depth offset per layer (the terrain's own
    // triangles never match the sheets' by more than a card's thickness, and without an offset the lower sheets
    // would poke through in patches).
    const decal = (m: THREE.Material, level: number) => { m.polygonOffset = true; m.polygonOffsetFactor = -level; m.polygonOffsetUnits = -level; return m; };
    const ground = (color: string, key: string, level: number) => decal(groundPaper(paper, { color, key }), level);
    this.mats = {
      turf: ground(COLORS.turf, 'air-turf', 2), apron: decal(this.apron, 4), taxiway: ground(COLORS.taxiway, 'air-taxi', 6), runway: ground(COLORS.runway, 'air-runway', 8),
      line: decal(materials.matte(COLORS.line, { decal: true }), 12), centreline: decal(materials.matte(COLORS.centreline, { decal: true }), 12), edge: decal(materials.matte(COLORS.edge, { decal: true }), 10),
    };
  }

  /** True once the airfield has been laid down. */
  get built(): boolean { return this.builtFor >= 0; }
  /** How many standing pieces (terminals and the tower) the airfield has. */
  get pieces(): number { return this.risers.length; }

  /**
   * Build (or re-drape) the airfield when the player is within range. `loaded` changes whenever a terrain tile arrives,
   * so the sheets are laid again on the better ground; `heightAt` is elevation above sea level, or undefined where no
   * tile is loaded. With `terrain` (the height grids of the tiles near the airfield) the sheets are made in a worker and
   * laid when they arrive; without it (a test, a capture) they are made here at once.
   */
  sync(focus: THREE.Vector3, loaded: number, heightAt: (x: number, z: number) => number | undefined, terrain?: () => TerrainTile[]): void {
    const d = Math.hypot(focus.x - this.centre.x, focus.z - this.centre.z);
    if (d > this.centre.radius + BUILD_RANGE_M || loaded === this.builtFor) return;
    const h: HeightFn = (x, z) => (heightAt(x, z) ?? AERODROME_ELEVATION_M) - BASE_ELEVATION_M;
    if (!terrain || this.workerFailed || !prints.available || !sheetsWorkerAvailable()) {
      this.builtFor = loaded;
      this.lay(buildSheets(this.data, h));
      if (this.risers.length === 0) { this.riseFrom.copy(focus); this.raise(h); }
      return;
    }
    if (this.busy) return; // sheets of an earlier ground are being made; the next frame asks again if the ground has changed since
    this.busy = true;
    const first = this.risers.length === 0;
    const from = { x: focus.x, z: focus.z };
    const made: [Promise<Sheet[]>, Promise<PrintRecord[] | undefined>] = [
      layInWorker(this.data, terrain()),
      first ? prints.prepare({ kind: 'terminals', from }) : Promise.resolve(undefined),
    ];
    void Promise.all(made).then(([sheets, records]) => {
      this.busy = false;
      if (this.gone) { if (records) releasePrints(records); return; }
      this.builtFor = loaded;
      this.lay(sheets);
      if (this.risers.length === 0) { this.riseFrom.set(from.x, 0, from.z); this.raise(h, records); }
    }, () => { this.busy = false; this.workerFailed = true; /* the worker failed: the next frame lays the sheets here */ });
  }
  private busy = false;
  private gone = false;
  private workerFailed = false;
  private numeralMats: THREE.Material[] = [];

  /** Put the sheets in the scene, replacing the earlier ones: the main thread only wraps the arrays in geometry. */
  private lay(sheets: readonly Sheet[]): void {
    this.wake();
    for (const c of [...this.sheets.children]) { (c as THREE.Mesh).geometry.dispose(); this.sheets.remove(c); }
    for (const s of sheets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
      g.setIndex(new THREE.BufferAttribute(s.idx, 1));
      // a printed sheet is lit as a flat sheet: normals straight up, so the terrain's small tilts never show as streaks
      const n = new Float32Array(s.pos.length);
      for (let i = 1; i < n.length; i += 3) n[i] = 1;
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      const mesh = new THREE.Mesh(g, s.numeral === undefined ? this.mats[s.key]! : this.numeralMaterial(s.numeral));
      mesh.receiveShadow = true; mesh.renderOrder = s.order; mesh.frustumCulled = true;
      this.sheets.add(mesh);
    }
  }

  /** The runway numerals, "20" at the north end and "02" at the south end, each its own print. */
  private numeralMaterial(n: number): THREE.Material {
    let m = this.numeralMats[n];
    if (!m) {
      const tex = numeralsTexture(); drawNumerals(tex, n === 0 ? '20' : '02'); this.numerals.push(tex);
      const mat = paperMaterial({ color: '#ffffff', map: tex, alphaTest: 0.5 }); mat.polygonOffset = true; mat.polygonOffsetFactor = -14; mat.polygonOffsetUnits = -14; mat.userData.paper = true;
      m = this.numeralMats[n] = mat;
    }
    return m;
  }

  /** The folded pieces: terminals and the control tower, risen from the player outward. Their cards come from the print worker when it made them. */
  private raise(h: HeightFn, records?: PrintRecord[]): void {
    const build = () => buildTerminalPieces(this.data, this.paper, this.riseFrom);
    this.wake();
    const pieces = records ? prints.replay(records, build).result : build();
    pieces.forEach(({ node, fp }, i) => {
      const g = new THREE.Group(); g.add(node); g.rotation.y = fp.yaw; g.position.set(fp.centroid[0], 0, fp.centroid[1]);
      g.position.y = Math.max(...fp.footprint.map(([x, z]) => h(x, z))) + 0.05;
      registerGlow(g);
      markPaper(g);
      this.group.add(g);
      const spring = new FlapSpring({ p: 0, size: 0.6 });
      this.risers.push({ group: g, fold: (p01) => (node.userData.follow as (p: number) => void)(p01), spring, delay: 0.3 + i * 0.12, at: this.clock, stood: false });
      (node.userData.follow as (p: number) => void)(0);
    });
  }

  /**
   * Hide the whole airfield while none of it can be in view: one test for the field in place of one for each of its
   * sheets and cards in the camera pass and again in the shadow pass. The ball is the aerodrome with room for the
   * tower and for the longest shadow kept.
   */
  cullTo(frustum: THREE.Frustum): void {
    this.ball.center.set(this.centre.x, this.group.position.y, this.centre.z);
    this.ball.radius = this.centre.radius + CULL_MARGIN_M;
    const inView = frustum.intersectsSphere(this.ball);
    if (this.group.visible !== inView) this.group.visible = inView;
  }
  private readonly ball = new THREE.Sphere();
  /** How long none of the airfield has been in view (s). */
  private unseenS = 0;
  /** True where memory is short (a phone): the prints leave the GPU after `SHORT_FREE_S`. */
  shortMemory = false;

  /** Takes the airfield's own prints off the GPU. Their pictures stay here, and the renderer sends one again when it next draws it. */
  private freePrints(): void {
    this.group.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat() as THREE.MeshLambertMaterial[]) {
        if (m.map !== this.paper.map) m.map?.dispose();
        m.emissiveMap?.dispose();
      }
    });
  }

  /** Back to flat (the capture hook's restart): the terminals rise again from the player. */
  rearm(): void { this.wake(); this.clock = 0; for (const r of this.risers) { r.spring.reset(0); r.at = 0; r.stood = false; r.fold(0); } }

  /** Advance the rise by `dt` seconds. */
  update(dt: number): void {
    this.clock += dt;
    const unseen = this.group.visible ? 0 : this.unseenS + dt;
    const limit = this.shortMemory ? SHORT_FREE_S : UNSEEN_FREE_S;
    if (this.unseenS <= limit && unseen > limit) this.freePrints();
    this.unseenS = unseen;
    if (this.still) return;
    let moving = false;
    for (const r of this.risers) {
      if (r.stood) continue;
      if (this.clock - r.at >= r.delay) r.spring.set(1);
      r.fold(r.spring.step(dt));
      // a piece that stands at rest is left as it is: a fold sets every hinge of the piece again, with the same angles
      if (r.spring.atRest && r.spring.target === 1) r.stood = true; else moving = true;
    }
    // laid and standing: nothing in the airfield moves until the ground changes or the scene restarts, so its matrices are worked out once
    if (!moving && this.builtFor >= 0) { freezeStatic(this.group); this.still = true; }
  }

  /** True while the airfield is laid and every terminal stands at rest: its matrices are frozen (render/frozen.ts) and no hinge is set. */
  private still = false;
  /** Something of the airfield is about to change (new sheets, new pieces, a restart): its matrices follow again. */
  private wake(): void {
    if (!this.still) return;
    thaw(this.group);
    this.still = false;
  }

  dispose(): void {
    this.gone = true;
    for (const c of this.sheets.children) (c as THREE.Mesh).geometry.dispose();
    this.numerals.forEach((t) => t.dispose());
    this.group.removeFromParent();
  }
}
