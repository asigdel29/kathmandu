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
import { lettersGeometry, outlineGeometry, polygonGeometry, quadsGeometry, ribbonGeometry, runwayMarkings, type HeightFn } from './airGeometry.ts';
import { markPaper } from './paperPlane.ts';
import { airfieldCentre, foldFootprint, pointInRing, runwayEnds, TIA, type TiaData } from './tia.ts';

type Pt = [number, number];
const prismFold = (kit3d as unknown as { prismFold(fp: Pt[], opts: Record<string, unknown>): THREE.Group }).prismFold;

/** Surface elevation of the aerodrome (metres above sea level): the height used where no terrain tile is loaded yet. */
export const AERODROME_ELEVATION_M = 1338;
/** The airfield is built once the player is within this distance of its edge (the terrain rings reach ~4 km). */
export const BUILD_RANGE_M = 3000;

const COLORS = {
  turf: '#C4BE94',          // GROUND_BY_COVER.grass: the airfield's mown turf
  apron: PALETTE.rcc,       // unfinished concrete
  taxiway: PALETTE.road,    // the road strip's warm grey
  runway: '#706C69',        // darker asphalt (a step under the road strip)
  line: PALETTE.plaster,    // cream markings
  centreline: PALETTE.marigold,
  edge: PALETTE.cutEdge,
};
/** Lift of each sheet above the terrain, metres (a card's thickness apart): turf, apron, taxiway, runway, markings. */
const LIFT = { turf: 0.5, apron: 0.7, taxiway: 0.9, runway: 1.1, edge: 1.2, mark: 1.3 };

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

/** A terminal's wall: cream upper storey, a timber eave band, a glazed lower band of lit panes between piers. */
function terminalWall(body: string, trim: string): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0, h = b.y1 - b.y0, y = (f: number) => b.y0 + f * h;
    P.fill(body);
    P.layer(rectPts(b.x0, y(0.88), b.x1, b.y1), PALETTE.timber, { rim: 0.2, depth: 0.5 });                // eave band
    P.layer(rectPts(b.x0, b.y0, b.x1, y(0.12)), PALETTE.rcc, { rim: 0.2, depth: 0.4 });                    // plinth
    const n = Math.max(3, Math.round(w / 4.2)), step = w / n;
    const panes = (g: CanvasRenderingContext2D) => { for (let i = 0; i < n; i++) g.fillRect(b.x0 + i * step + step * 0.12, y(0.2), step * 0.76, y(0.58) - y(0.2)); };
    P.layer(panes, '#34414F', { depth: 0.45, rim: 0.1 });
    P.glow(panes);
    P.layer((g) => { for (let i = 0; i < n; i++) g.fillRect(b.x0 + i * step + step * 0.2, y(0.66), step * 0.6, y(0.8) - y(0.66)); }, trim, { depth: 0.4 }); // clerestory ribbon
    P.felt(0.22);
  };
}
function terminalRoof(color: string, rib: string): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0, d = b.y1 - b.y0;
    P.fill(color);
    P.layer((g) => { const n = Math.max(4, Math.round(w / 6)); for (let i = 0; i < n; i++) g.fillRect(b.x0 + (i + 0.4) * (w / n), b.y0 + d * 0.04, (w / n) * 0.2, d * 0.92); }, rib, { depth: 0.5 });
    P.layer(rectPts(b.x0 + w * 0.02, b.y0 + d * 0.02, b.x1 - w * 0.02, b.y0 + d * 0.06), PALETTE.timber, { depth: 0.4 });
    P.felt(0.22);
  };
}

interface Riser { group: THREE.Group; fold: (p: number) => void; spring: FlapSpring; delay: number; at: number }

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
   * so the sheets are laid again on the better heights; `heightAt` is elevation above sea level, or undefined where no
   * tile is loaded.
   */
  sync(focus: THREE.Vector3, loaded: number, heightAt: (x: number, z: number) => number | undefined): void {
    const d = Math.hypot(focus.x - this.centre.x, focus.z - this.centre.z);
    if (d > this.centre.radius + BUILD_RANGE_M || loaded === this.builtFor) return;
    this.builtFor = loaded;
    const h: HeightFn = (x, z) => (heightAt(x, z) ?? AERODROME_ELEVATION_M) - BASE_ELEVATION_M;
    this.lay(h);
    if (this.risers.length === 0) { this.riseFrom.copy(focus); this.raise(h); }
  }

  private mesh(g: THREE.BufferGeometry, key: string, order: number): THREE.Mesh {
    const m = new THREE.Mesh(g, this.mats[key]!);
    m.receiveShadow = true; m.renderOrder = order; m.frustumCulled = true;
    this.sheets.add(m);
    return m;
  }

  private lay(h: HeightFn): void {
    for (const c of [...this.sheets.children]) { (c as THREE.Mesh).geometry.dispose(); this.sheets.remove(c); }
    const d = this.data;
    this.mesh(polygonGeometry(d.aerodrome, h, LIFT.turf, 12), 'turf', 0);
    this.mesh(outlineGeometry(d.aerodrome, 0.5, h, LIFT.turf + 0.02, 10), 'edge', 1);
    for (const a of d.aprons) {
      this.mesh(polygonGeometry(a.ring, h, LIFT.apron, 10), 'apron', 2);
      this.mesh(outlineGeometry(a.ring, 0.3, h, LIFT.apron + 0.04, 8), 'edge', 3);
    }
    // taxiways and stand lead-ins: one sheet per width, merged
    for (const t of d.taxiways) {
      this.mesh(ribbonGeometry(t.line, t.width, h, LIFT.taxiway, 10), 'taxiway', 4);
      this.mesh(ribbonGeometry(t.line, 0.45, h, LIFT.mark, 8), 'centreline', 6);
    }
    for (const p of d.parking) this.mesh(ribbonGeometry(p.line, 0.4, h, LIFT.mark, 6), 'centreline', 6);
    // the runway: strip, displaced thresholds, cut edges, markings
    const { a, b } = runwayEnds(d);
    this.mesh(ribbonGeometry([a, b], d.runway.width, h, LIFT.runway, 14), 'runway', 5);
    for (const t of d.runway.thresholds) this.mesh(ribbonGeometry(t, d.runway.width, h, LIFT.runway, 14), 'runway', 5);
    const hw = d.runway.width / 2, tx = (b[0] - a[0]), tz = (b[1] - a[1]), tl = Math.hypot(tx, tz), nx = -tz / tl, nz = tx / tl;
    for (const s of [1, -1]) this.mesh(ribbonGeometry([[a[0] + nx * s * hw, a[1] + nz * s * hw], [b[0] + nx * s * hw, b[1] + nz * s * hw]], 0.5, h, LIFT.edge, 14), 'edge', 6);
    const mk = runwayMarkings({ a, b, width: d.runway.width });
    this.mesh(quadsGeometry(mk.centre, h, LIFT.mark), 'line', 7);
    this.mesh(quadsGeometry(mk.edges, h, LIFT.mark), 'line', 7);
    this.mesh(quadsGeometry(mk.bars, h, LIFT.mark), 'line', 7);
    // numerals at each end, read from the approach: "20" at the north end (landing south-west), "02" at the south end
    this.numerals.forEach((t) => t.dispose()); this.numerals = [];
    for (const [end, label, sign] of [[a, '20', 1], [b, '02', -1]] as const) {
      const tex = numeralsTexture(); drawNumerals(tex, label); this.numerals.push(tex);
      const m = paperMaterial({ color: '#ffffff', map: tex, alphaTest: 0.5 }); m.polygonOffset = true; m.polygonOffsetFactor = -14; m.polygonOffsetUnits = -14; m.userData.paper = true;
      const u = 60;
      const g = lettersGeometry(end[0] + (tx / tl) * sign * u, end[1] + (tz / tl) * sign * u, (tx / tl) * sign, (tz / tl) * sign, 18, 18, h, LIFT.mark);
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = 8; this.sheets.add(mesh);
    }
  }

  /** The folded pieces: terminals and the control tower, risen from the player outward. */
  private raise(h: HeightFn): void {
    const d = this.data;
    const pieces: { ring: Pt[]; height: number; kind: 'terminal' | 'tower'; name: string }[] = [
      ...d.terminals.map((t) => ({ ring: t.ring, height: Math.max(6, t.height) * 1.3, kind: 'terminal' as const, name: t.name })),
      ...d.towers.map((ring) => ({ ring, height: 22, kind: 'tower' as const, name: 'tower' })),
    ];
    pieces.sort((p, q) => dist2(p.ring, this.riseFrom) - dist2(q.ring, this.riseFrom));
    pieces.forEach((p, i) => {
      const fp = foldFootprint(p.ring, p.kind === 'tower' ? 0.5 : 3, p.kind === 'tower' ? 8 : 12);
      const walls = p.kind === 'tower' ? [terminalWall(PALETTE.plaster, PALETTE.marigold)] : [terminalWall(p.name.startsWith('International') ? '#C98F6E' : PALETTE.plaster, PALETTE.flagBlue), terminalWall(PALETTE.plaster, PALETTE.marigold)];
      const node = prismFold(fp.footprint, {
        h: p.height, roof: 'flat', paper: this.paper, thickness: 0.12, edgeWidth: 0.08, print: { pxPerUnit: 14 }, center: true, seed: 21 + i,
        paints: { wall: walls, roof: terminalRoof(p.kind === 'tower' ? PALETTE.rcc : PALETTE.kraft, p.kind === 'tower' ? PALETTE.timber : PALETTE.brickDeep) },
      });
      const g = new THREE.Group(); g.add(node); g.rotation.y = fp.yaw; g.position.set(fp.centroid[0], 0, fp.centroid[1]);
      g.position.y = Math.max(...fp.footprint.map(([x, z]) => h(x, z))) + 0.05;
      registerGlow(g);
      markPaper(g);
      this.group.add(g);
      const spring = new FlapSpring({ p: 0, size: 0.6 });
      this.risers.push({ group: g, fold: (p01) => (node.userData.follow as (p: number) => void)(p01), spring, delay: 0.3 + i * 0.12, at: this.clock });
      (node.userData.follow as (p: number) => void)(0);
    });
  }

  /** Back to flat (the capture hook's restart): the terminals rise again from the player. */
  rearm(): void { this.clock = 0; for (const r of this.risers) { r.spring.reset(0); r.at = 0; r.fold(0); } }

  /** Advance the rise by `dt` seconds. */
  update(dt: number): void {
    this.clock += dt;
    for (const r of this.risers) {
      if (this.clock - r.at >= r.delay) r.spring.set(1);
      r.fold(r.spring.step(dt));
    }
  }

  dispose(): void {
    for (const c of this.sheets.children) (c as THREE.Mesh).geometry.dispose();
    this.numerals.forEach((t) => t.dispose());
    this.group.removeFromParent();
  }
}

function dist2(ring: Pt[], p: THREE.Vector3): number { let x = 0, z = 0; for (const q of ring) { x += q[0] / ring.length; z += q[1] / ring.length; } return (x - p.x) ** 2 + (z - p.z) ** 2; }
