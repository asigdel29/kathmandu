/**
 * The route on the ground: marigold chevrons cut from card, laid on the road ahead of the player and pointing the way,
 * with a short ink shadow. They sit at fixed distances along the route (they do not slide as the player moves), reach
 * a short way ahead, and are laid again only when the player has moved a metre or the route has changed.
 * `RouteGuide` ties the route search (`route.ts`) to these marks for `main.ts`.
 */
import * as THREE from 'three';
import type { NavGraph } from '../traffic/NavGraph.ts';
import type { XZ } from './projection.ts';
import { RouteTracker, routeTarget, type RouteMode, type RouteView } from './route.ts';

export interface Mark { x: number; z: number; /** unit direction of the route there */ dx: number; dz: number }

/** Distance from the first point to each point of a polyline, m. */
export function cumulative(points: readonly XZ[]): number[] {
  const out: number[] = [];
  let d = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) d += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
    out.push(d);
  }
  return out;
}

/** The marks on the route ahead of `view.at`: one every `spacing` m of route distance (from the route's start), up to `reach` m ahead, short of the end. */
export function marksAhead(view: RouteView, cum: readonly number[], spacing: number, reach: number): Mark[] {
  const pts = view.points;
  const out: Mark[] = [];
  if (pts.length < 2) return out;
  const i0 = Math.min(Math.max(1, view.next), pts.length - 1);
  const base = pts[i0 - 1]!;
  const d0 = cum[i0 - 1]! + Math.hypot(view.at.x - base.x, view.at.z - base.z);
  const total = cum[cum.length - 1]!;
  const stop = Math.min(total, d0 + reach);
  let i = i0;
  for (let d = Math.ceil((d0 - 1e-6) / spacing) * spacing; d <= stop && d < total; d += spacing) {
    while (i < pts.length - 1 && cum[i]! <= d) i++;
    const a = pts[i - 1]!; const b = pts[i]!;
    const l = cum[i]! - cum[i - 1]!;
    if (l <= 0) continue;
    const t = (d - cum[i - 1]!) / l;
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
  }
  return out;
}

const MARIGOLD = new THREE.Color('#E8902B');
const INK = new THREE.Color('#2E2520');
/** Chevron size by mode: length, width, arm thickness, spacing and reach, m. */
const SIZE: Record<RouteMode, { l: number; w: number; t: number; spacing: number; reach: number }> = {
  walk: { l: 1.0, w: 1.5, t: 0.4, spacing: 5, reach: 80 },
  drive: { l: 2.0, w: 3.0, t: 0.7, spacing: 12, reach: 200 },
};
const MAX_MARKS = 24;
/** Two arms of two triangles each, for the shadow and for the card. */
const VERTS_PER_MARK = 2 * 2 * 2 * 3;
const LIFT_M = 0.12;
const RELAY_M = 1;

/** The chevrons in the world: one mesh, one draw, its buffer written in place. */
export class RouteMarks {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(MAX_MARKS * VERTS_PER_MARK * 3);
  private col = new Float32Array(MAX_MARKS * VERTS_PER_MARK * 3);
  private geo = new THREE.BufferGeometry();
  private cum: number[] = [];
  private revision = -1;
  private mode?: RouteMode;
  private lx = Infinity;
  private lz = Infinity;
  /** How many times the marks were laid (the debug view reads it). */
  lays = 0;

  constructor(parent: THREE.Object3D) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.fog = false;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'route-marks';
    this.mesh.frustumCulled = false; // the buffer changes as the player moves; one small draw
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /** Lays the marks on the route ahead (none without a route). `revision` tells a new route from the old one. */
  update(view: RouteView | undefined, mode: RouteMode | undefined, revision: number, groundY: (x: number, z: number) => number): void {
    if (!view || !mode) { if (this.mesh.visible) { this.mesh.visible = false; this.revision = -1; } return; }
    if (revision !== this.revision) { this.cum = cumulative(view.points); this.lx = Infinity; }
    if (revision === this.revision && mode === this.mode && Math.abs(view.at.x - this.lx) + Math.abs(view.at.z - this.lz) < RELAY_M) return;
    this.revision = revision; this.mode = mode; this.lx = view.at.x; this.lz = view.at.z;
    const s = SIZE[mode];
    const marks = marksAhead(view, this.cum, s.spacing, s.reach);
    const n = Math.min(MAX_MARKS, marks.length);
    let v = 0;
    const put = (x: number, y: number, z: number, c: THREE.Color) => {
      this.pos[v * 3] = x; this.pos[v * 3 + 1] = y; this.pos[v * 3 + 2] = z;
      this.col[v * 3] = c.r; this.col[v * 3 + 1] = c.g; this.col[v * 3 + 2] = c.b; v++;
    };
    for (let k = 0; k < n; k++) {
      const m = marks[k]!;
      const y = groundY(m.x, m.z) + LIFT_M;
      const rx = -m.dz; const rz = m.dx; // to one side
      for (const layer of [0, 1]) {
        // the shadow lies a little back and to one side, just under the card
        const ox = layer === 0 ? -m.dx * 0.12 + rx * 0.08 : 0; const oz = layer === 0 ? -m.dz * 0.12 + rz * 0.08 : 0;
        const ly = layer === 0 ? y - 0.02 : y; const c = layer === 0 ? INK : MARIGOLD;
        const tipX = m.x + m.dx * s.l * 0.5 + ox; const tipZ = m.z + m.dz * s.l * 0.5 + oz;
        for (const side of [-1, 1]) {
          const bx = m.x - m.dx * s.l * 0.5 + rx * side * s.w * 0.5 + ox; const bz = m.z - m.dz * s.l * 0.5 + rz * side * s.w * 0.5 + oz;
          const tix = tipX - m.dx * s.t; const tiz = tipZ - m.dz * s.t;
          const bix = bx - m.dx * s.t; const biz = bz - m.dz * s.t;
          put(tipX, ly, tipZ, c); put(bx, ly, bz, c); put(bix, ly, biz, c);
          put(tipX, ly, tipZ, c); put(bix, ly, biz, c); put(tix, ly, tiz, c);
        }
      }
    }
    this.geo.setDrawRange(0, v);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.mesh.visible = v > 0;
    this.lays++;
  }
}

/** A marker the route may go to; the current one is chosen. */
interface Target extends XZ { current: boolean }

export interface RouteGuideState {
  graph: NavGraph;
  /** The player (or his vehicle). */
  x: number; z: number;
  waypoint?: XZ;
  mission: readonly Target[];
  job: readonly Target[];
  /** walk or drive; undefined (no route) when sailing or flying. */
  mode?: RouteMode;
  /** Seconds. */
  now: number;
  groundY: (x: number, z: number) => number;
}

/** The route to the waypoint, the mission marker or the job marker, for the maps (`update` returns it) and on the ground. */
export class RouteGuide {
  readonly tracker = new RouteTracker();
  readonly marks: RouteMarks;

  constructor(parent: THREE.Object3D) { this.marks = new RouteMarks(parent); }

  update(s: RouteGuideState): RouteView | undefined {
    const route = this.tracker.update(s.graph, s.x, s.z, routeTarget(s.waypoint, s.mission, s.job), s.mode, s.now);
    const view = route ? this.tracker : undefined;
    this.marks.update(view, s.mode, this.tracker.revision, s.groundY);
    return view;
  }
}
