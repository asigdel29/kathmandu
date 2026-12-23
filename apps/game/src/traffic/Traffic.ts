import { hyp } from '../fastMath.ts';
import * as THREE from 'three';
import type { VehicleTuning, VehicleType } from '@ktm/schema';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import type { DynamicCull } from '../render/dynamicCull.ts';
import type { GroundBox } from '../physics/walls.ts';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { hasPuppetTemplate, preparePuppet, type PuppetKind } from '../paper/puppet.ts';
import { seatOffset } from '../vehicles/seats.ts';
import { prints } from '../paper/prints/service.ts';
import { driverClone, hasVehicleTemplate, instantiateVariant, prepareVehicle, setRoll, setWheels, type VehicleRig } from '../vehicles/paperVehicle.ts';
import { hashSeed, variantOf } from '../vehicles/vehicleSpec.ts';
import { attachLod, castsShadow, nextLevel, projectedPx, setLevel, setShadow, type LodLevel, type VehicleLod } from '../vehicles/vehicleLod.ts';
import { IDM, idmAccel, idmStep } from './idm.ts';
import { laneCentre } from './lane.ts';
import { MIN_ROAD_WIDTH_M, TWO_WHEELERS, pickVehicleType, spinStep, steerAngle } from './mix.ts';
import { isDrivable, type Exit, type GraphEdge, type NavGraph } from './NavGraph.ts';

interface XZ { x: number; z: number }

/** The parts of a vehicle tuning the traffic model needs. */
export interface TrafficSpec { length: number; width: number; maxSpeedKmh: number }

export interface TrafficOptions {
  /** Vehicle cap. */
  max: number;
  /** New vehicles appear on edges within this distance of the player, m. */
  spawnRadius: number;
  /** Once the cap has been reached, respawns keep at least this far from the player so they do not pop up in view, m. */
  minSpawnDistance: number;
  /** Spawns always keep at least this far from the player, m. */
  playerClearance: number;
  /** Vehicles farther than this from the player are removed, m. */
  despawnRadius: number;
  /** At a node with three or more edges, yield while another vehicle with priority is within this distance of it, m. */
  yieldRadius: number;
  /** Spawn attempts per step. */
  spawnAttempts: number;
  random: () => number;
  /**
   * Share of `max` the sim aims to hold right now, 0..1 (rush hour: 1 at the peaks, 0.4 at 03:00). Cars already on the
   * road beyond it are not removed, they simply stop being replaced. Default 1.
   */
  density?: () => number;
  /** Multiplies an edge's chance of getting a spawn at its midpoint (junctions known to jam). Default 1 everywhere. */
  spawnWeight?: (x: number, z: number) => number;
}

export const TRAFFIC_DEFAULTS: TrafficOptions = {
  max: 60, spawnRadius: 300, minSpawnDistance: 60, playerClearance: 25, despawnRadius: 450, yieldRadius: 8, spawnAttempts: 8, random: Math.random,
};

export interface TrafficCar {
  id: number;
  type: VehicleType;
  length: number; width: number;
  /** Own top speed, m/s. */
  maxSpeed: number;
  /** Fraction of the speed limit this driver aims for (0.85..1). */
  eagerness: number;
  edge: GraphEdge;
  /** Travelling edge.from -> edge.to. */
  forward: boolean;
  /** Distance travelled along the current edge from its entry node, m. */
  s: number;
  v: number;
  accel: number;
  yielding: boolean;
  /** Seconds spent yielding in a row; past YIELD_PATIENCE_S the vehicle goes anyway, which breaks any standoff. */
  yieldTime: number;
  /** Sideways shift from the lane centre toward the kerb (the left), m: a motorbike filtering past a stopped vehicle. */
  lat: number;
  /** Planned exits after the current edge, nearest first. */
  route: Exit[];
  /** World pose of the lane centre under the vehicle; yaw with forward = (sin yaw, cos yaw). y is interpolated from the nodes. */
  x: number; y: number; z: number; yaw: number;
}

/** How far ahead the route is planned and leaders are searched for, m. */
const LOOKAHEAD_M = 80;
/** Junctions closer than this are checked for right of way, m. */
const YIELD_LOOKAHEAD_M = 40;
/** Front bumper stops this far before a junction node it yields at, m. */
const STOP_BACK_M = 3;
const YIELD_PATIENCE_S = 6;
/** No spawn within this distance of another vehicle in the same lane, m. */
const SPAWN_SPACING_M = 15;
/** Nor within this straight-line distance of any vehicle. */
const SPAWN_CLEARANCE_M = 6;
const MIN_SPAWN_EDGE_M = 8;
/** A motorbike filters past vehicles slower than this (m/s), along the kerb, when the lane has room. */
const FILTER_BELOW_MS = 3;
/** Clear space it keeps beside the vehicle it passes, m; and how far it may overhang the lane edge, m. */
const FILTER_CLEARANCE_M = 0.15;
const FILTER_EDGE_SLACK_M = 0.25;
/** It crawls at this speed (m/s) while it filters, shifts sideways at FILTER_LATERAL_MS, and watches this far behind and ahead, m. */
const FILTER_SPEED_MS = 4;
const FILTER_LATERAL_MS = 1.5;
const FILTER_BEHIND_M = 6;
const FILTER_AHEAD_M = 14;
/** Below this distance to the next edge, its lower speed limit applies, m. */
const LIMIT_PREVIEW_M = 25;
/** Obstacles (player, drivable vehicles) are noticed this far ahead, m. */
const OBSTACLE_LOOKAHEAD_M = 30;
/** Lateral reach beyond half the vehicle width within which an obstacle blocks the lane, m. */
const OBSTACLE_MARGIN_M = 1.5;
/** Assumed half-length of an obstacle, m. */
const OBSTACLE_HALF_M = 1.5;

const kmh = (v: number) => v / 3.6;
const entryNode = (a: { edge: GraphEdge; forward: boolean }) => (a.forward ? a.edge.from : a.edge.to);
const exitNode = (a: { edge: GraphEdge; forward: boolean }) => (a.forward ? a.edge.to : a.edge.from);
const laneKey = (e: GraphEdge, forward: boolean) => (forward ? e.id : -e.id);

/**
 * Ambient traffic on the stitched nav graph, without any rendering or physics: spawning and despawning around the player,
 * route choice at nodes, IDM car-following along the planned route, right of way at junctions and left-hand lane poses.
 */
export class TrafficSim {
  readonly cars: TrafficCar[] = [];
  onSpawn?: (a: TrafficCar) => void;
  onDespawn?: (a: TrafficCar) => void;
  private opts: TrafficOptions;
  private nextId = 1;
  private filled = false;
  private candidates: { edges: GraphEdge[]; cum: number[]; total: number; version: number; at: XZ } | undefined;

  constructor(private graph: NavGraph, private specs: Record<VehicleType, TrafficSpec>, opts: Partial<TrafficOptions> = {}) {
    this.opts = { ...TRAFFIC_DEFAULTS, ...opts };
  }

  /** Place a vehicle explicitly (tests and scripted scenes); s is measured from the entry node in the travel direction. */
  addCar(type: VehicleType, edge: GraphEdge, forward: boolean, s: number, v = 0): TrafficCar {
    const spec = this.specs[type];
    const a: TrafficCar = {
      id: this.nextId++, type, length: spec.length, width: spec.width, maxSpeed: kmh(spec.maxSpeedKmh), eagerness: 0.85 + 0.15 * this.opts.random(),
      edge, forward, s, v, accel: 0, yielding: false, yieldTime: 0, lat: 0, route: [], x: 0, y: 0, z: 0, yaw: 0,
    };
    this.planRoute(a);
    this.pose(a);
    this.cars.push(a);
    this.onSpawn?.(a);
    return a;
  }

  /** obstacles: things in the world traffic must not drive into (the player, the drivable vehicles), world XZ. */
  step(dt: number, player: XZ, obstacles: readonly XZ[] = []): void {
    this.despawn(player);
    this.spawn(player);
    if (this.cars.length >= this.cap()) this.filled = true;
    if (dt <= 0 || this.cars.length === 0) return;

    // Lanes (directed edges) sorted by position, and who is near which junction node.
    const lanes = new Map<number, TrafficCar[]>();
    for (const a of this.cars) {
      const k = laneKey(a.edge, a.forward);
      const l = lanes.get(k); if (l) l.push(a); else lanes.set(k, [a]);
    }
    for (const l of lanes.values()) l.sort((p, q) => p.s - q.s);
    const near = new Map<string, { a: TrafficCar; d: number; leaving: boolean }[]>();
    const reg = (node: string, a: TrafficCar, d: number, leaving: boolean) => {
      if (d >= this.opts.yieldRadius || this.graph.driveDegree(node) < 3) return;
      const l = near.get(node); const item = { a, d, leaving };
      if (l) l.push(item); else near.set(node, [item]);
    };
    for (const a of this.cars) {
      reg(entryNode(a), a, a.s, true);
      let d = a.edge.length - a.s;
      reg(exitNode(a), a, d, false);
      for (const x of a.route) { if (d >= this.opts.yieldRadius) break; d += x.edge.length; reg(x.forward ? x.edge.to : x.edge.from, a, d, false); }
    }

    // Accelerations from the pre-step state, then integrate.
    const gaps = new Map<TrafficCar, number>();
    for (const a of this.cars) {
      let limit = this.limitFor(a);
      const filtering = this.filterLateral(a, lanes, dt);
      if (filtering) limit = Math.min(limit, FILTER_SPEED_MS);
      let { gap, dv } = this.leader(a, lanes);
      const block = this.obstacleGap(a, obstacles);
      if (block < gap) { gap = block; dv = a.v; }
      a.yielding = false;
      const stop = this.yieldStop(a, near);
      if (stop !== undefined && a.yieldTime < YIELD_PATIENCE_S && stop < gap) { gap = stop; dv = a.v; a.yielding = true; }
      a.yieldTime = a.yielding ? a.yieldTime + dt : 0;
      a.accel = idmAccel(a.v, limit * a.eagerness, gap, dv, IDM);
      gaps.set(a, gap);
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const a = this.cars[i]!;
      const r = idmStep(a.v, a.accel, dt, this.vMax(a), gaps.get(a));
      a.v = r.v;
      if (!this.advance(a, r.ds)) { this.cars.splice(i, 1); this.onDespawn?.(a); continue; }
      this.pose(a);
    }
  }

  /** How many vehicles the sim aims to hold now: `max` scaled by the density. */
  private cap(): number {
    const d = this.opts.density?.() ?? 1;
    return Math.max(0, Math.round(this.opts.max * Math.min(1, Math.max(0, Number.isFinite(d) ? d : 1))));
  }

  private despawn(player: XZ): void {
    const far = this.opts.despawnRadius;
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const a = this.cars[i]!;
      if (a.edge.removed || hyp(a.x - player.x, a.z - player.z) > far) { this.cars.splice(i, 1); this.onDespawn?.(a); continue; }
      // A planned edge streamed out: cut the route there and plan again on what is loaded now.
      const cut = a.route.findIndex((x) => x.edge.removed);
      if (cut >= 0) { a.route.length = cut; this.planRoute(a); }
    }
  }

  /** Drivable edges (not foot-class, lanes > 0) with any part within the spawn radius, weighted by length and speed so main roads carry more traffic. */
  private spawnCandidates(player: XZ): NonNullable<TrafficSim['candidates']> {
    const c = this.candidates;
    if (c && c.version === this.graph.version && hyp(c.at.x - player.x, c.at.z - player.z) < 20) return c;
    const edges: GraphEdge[] = []; const cum: number[] = []; let total = 0;
    const r = this.opts.spawnRadius;
    for (const e of this.graph.edgesNear(player, r)) {
      if (!isDrivable(e) || e.length < MIN_SPAWN_EDGE_M) continue;
      const a = this.graph.node(e.from)!; const b = this.graph.node(e.to)!;
      if (segmentDistance(player, a, b) > r) continue;
      total += e.length * (e.speed / 25) * (this.opts.spawnWeight ? this.opts.spawnWeight((a.x + b.x) / 2, (a.z + b.z) / 2) : 1);
      edges.push(e); cum.push(total);
    }
    this.candidates = { edges, cum, total, version: this.graph.version, at: { x: player.x, z: player.z } };
    return this.candidates;
  }

  private spawn(player: XZ): void {
    const o = this.opts;
    const cap = this.cap();
    if (this.cars.length >= cap) return;
    const c = this.spawnCandidates(player);
    if (c.edges.length === 0) return;
    const minD = Math.max(o.playerClearance, this.filled ? o.minSpawnDistance : 0);
    for (let k = 0; k < o.spawnAttempts && this.cars.length < cap; k++) {
      const pick = o.random() * c.total;
      let lo = 0; let hi = c.cum.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (c.cum[mid]! < pick) lo = mid + 1; else hi = mid; }
      const edge = c.edges[lo]!;
      const forward = edge.oneway || o.random() < 0.5;
      const type = pickVehicleType(o.random(), edge.width);
      const len = this.specs[type].length;
      if (edge.length < len + 2) continue;
      const s = len / 2 + 1 + o.random() * (edge.length - len - 2);
      const p = this.lanePoint(edge, forward, s);
      const d = hyp(p.x - player.x, p.z - player.z);
      if (d > o.spawnRadius || d < minD) continue;
      if (this.cars.some((a) => (a.edge === edge && a.forward === forward && Math.abs(a.s - s) < SPAWN_SPACING_M) || hyp(a.x - p.x, a.z - p.z) < SPAWN_CLEARANCE_M)) continue;
      const a = this.addCar(type, edge, forward, s, 0);
      a.v = this.vMax(a) * a.eagerness * (0.5 + 0.5 * o.random());
    }
  }

  /** Extend the planned route to the lookahead distance. */
  private planRoute(a: TrafficCar): void {
    let ahead = a.edge.length - a.s;
    let cur: Exit = { edge: a.edge, forward: a.forward };
    for (const x of a.route) { ahead += x.edge.length; cur = x; }
    while (ahead < LOOKAHEAD_M) {
      const next = this.chooseExit(cur, a.type);
      if (!next) break;
      a.route.push(next);
      ahead += next.edge.length;
      cur = next;
    }
  }

  /**
   * Pick how to leave the node at the end of `via`: no U-turn unless it is a dead end; straighter and faster roads are likelier;
   * roads too narrow for the vehicle type are avoided while any other way out exists.
   */
  private chooseExit(via: Exit, type: VehicleType): Exit | undefined {
    const node = via.forward ? via.edge.to : via.edge.from;
    // Footways and paths are in the graph for pedestrians; vehicles never turn onto them.
    const all = this.graph.exits(node).filter((x) => isDrivable(x.edge));
    const onward = all.filter((x) => x.edge !== via.edge);
    const ways = onward.length > 0 ? onward : all;
    const fits = ways.filter((x) => x.edge.width >= MIN_ROAD_WIDTH_M[type]);
    const options = fits.length > 0 ? fits : ways;
    if (options.length === 0) return undefined;
    const dIn = this.direction(via);
    let total = 0;
    const w = options.map((x) => {
      const d = this.direction(x);
      const straight = Math.max(0, dIn.x * d.x + dIn.z * d.z);
      total += 0.15 + 2 * straight * straight + x.edge.speed / 25;
      return total;
    });
    const pick = this.opts.random() * total;
    return options[w.findIndex((c) => c >= pick)] ?? options[options.length - 1];
  }

  private direction(x: Exit): XZ {
    const a = this.graph.node(x.forward ? x.edge.from : x.edge.to); const b = this.graph.node(x.forward ? x.edge.to : x.edge.from);
    if (!a || !b) return { x: 0, z: 0 };
    const l = hyp(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  }

  /** Speed limit of the current edge, eased down early when the next edge is slower, capped at the vehicle's top speed. */
  private limitFor(a: TrafficCar): number {
    let limit = kmh(a.edge.speed);
    const next = a.route[0];
    if (next && a.edge.length - a.s < LIMIT_PREVIEW_M) limit = Math.min(limit, kmh(next.edge.speed));
    return Math.min(limit, a.maxSpeed);
  }

  private vMax(a: TrafficCar): number { return Math.min(kmh(a.edge.speed), a.maxSpeed); }

  /** Gap to the nearest obstacle straight ahead within half a vehicle width plus OBSTACLE_MARGIN_M of the heading line. */
  private obstacleGap(a: TrafficCar, obstacles: readonly XZ[]): number {
    let best = Infinity;
    const fx = Math.sin(a.yaw); const fz = Math.cos(a.yaw);
    for (const o of obstacles) {
      const dx = o.x - a.x; const dz = o.z - a.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > OBSTACLE_LOOKAHEAD_M) continue;
      if (Math.abs(dx * fz - dz * fx) > a.width / 2 + OBSTACLE_MARGIN_M) continue;
      best = Math.min(best, Math.max(0, ahead - a.length / 2 - OBSTACLE_HALF_M));
    }
    return best;
  }

  /** Bumper-to-bumper gap to the nearest vehicle ahead along the planned route (Infinity if none within the lookahead). */
  private leader(a: TrafficCar, lanes: Map<number, TrafficCar[]>): { gap: number; dv: number } {
    const lane = lanes.get(laneKey(a.edge, a.forward))!;
    const i = lane.indexOf(a);
    let k = i + 1;
    // A motorbike that has moved over to the kerb sees past the vehicles it can filter by.
    if (a.type === 'motorbike') while (lane[k] && this.filterOffset(a, lane[k]!) !== undefined && a.lat >= this.filterOffset(a, lane[k]!)! - 0.1) k++;
    const ahead = lane[k];
    if (ahead) return { gap: ahead.s - a.s - (ahead.length + a.length) / 2, dv: a.v - ahead.v };
    let dist = a.edge.length - a.s;
    for (const x of a.route) {
      if (dist > LOOKAHEAD_M) break;
      const l = lanes.get(laneKey(x.edge, x.forward));
      const rear = l?.[0];
      if (rear && rear !== a) return { gap: dist + rear.s - (rear.length + a.length) / 2, dv: a.v - rear.v };
      dist += x.edge.length;
    }
    return { gap: Infinity, dv: 0 };
  }

  /**
   * Gap to a virtual stop line before the first junction (three or more edges) ahead where someone else has right of way:
   * a vehicle that has just left the node, or one approaching it that is closer (ties go to the older vehicle).
   */
  private yieldStop(a: TrafficCar, near: Map<string, { a: TrafficCar; d: number; leaving: boolean }[]>): number | undefined {
    let d = a.edge.length - a.s;
    let node = exitNode(a);
    const myEdges = new Set<GraphEdge>([a.edge, ...a.route.map((x) => x.edge)]);
    for (let k = 0; ; k++) {
      if (d > YIELD_LOOKAHEAD_M) return undefined;
      const others = near.get(node);
      if (others) {
        for (const o of others) {
          if (o.a === a) continue;
          // Same carriageway as one of my planned edges: that is following (or the opposite lane), not crossing.
          if (myEdges.has(o.a.edge)) continue;
          if (o.leaving || o.d < d || (o.d === d && o.a.id < a.id)) {
            const stop = d - a.length / 2 - STOP_BACK_M;
            return stop > 0.5 ? stop : undefined; // already over the line: clear the junction instead
          }
        }
      }
      const x = a.route[k];
      if (!x) return undefined;
      d += x.edge.length;
      node = x.forward ? x.edge.to : x.edge.from;
    }
  }

  /** Move along the route; false when the route ran out (the vehicle leaves the simulation). */
  private advance(a: TrafficCar, ds: number): boolean {
    a.s += ds;
    while (a.s >= a.edge.length) {
      const next = a.route.shift();
      if (!next) return false;
      a.s -= a.edge.length;
      a.edge = next.edge; a.forward = next.forward;
    }
    this.planRoute(a);
    return true;
  }

  private lanePoint(edge: GraphEdge, forward: boolean, s: number): { x: number; y: number; z: number; yaw: number } {
    const n0 = this.graph.node(forward ? edge.from : edge.to); const n1 = this.graph.node(forward ? edge.to : edge.from);
    if (!n0 || !n1) return { x: 0, y: 0, z: 0, yaw: 0 };
    const t = edge.length > 0 ? Math.min(1, Math.max(0, s / edge.length)) : 0;
    const c = laneCentre(n0, n1, t, edge.width);
    return { x: c.x, y: n0.y + (n1.y - n0.y) * t, z: c.z, yaw: Math.atan2(n1.x - n0.x, n1.z - n0.z) };
  }

  private pose(a: TrafficCar): void {
    Object.assign(a, this.lanePoint(a.edge, a.forward, a.s));
    // forward = (sin yaw, cos yaw), so the left-hand side (the kerb) is (cos yaw, -sin yaw)
    if (a.lat !== 0) { a.x += a.lat * Math.cos(a.yaw); a.z -= a.lat * Math.sin(a.yaw); }
  }

  /**
   * How far (m) a motorbike must sit toward the kerb to pass `b` in its lane, or undefined when it cannot: `b` is not a
   * motorbike, is standing or crawling, and the lane leaves room beside it (the bike may overhang the lane edge a little).
   */
  private filterOffset(a: TrafficCar, b: TrafficCar): number | undefined {
    if (b.type === 'motorbike' || b.v >= FILTER_BELOW_MS) return undefined;
    const need = b.width / 2 + a.width / 2 + FILTER_CLEARANCE_M;
    return a.edge.width / 4 - need >= -a.width / 2 - FILTER_EDGE_SLACK_M ? need : undefined;
  }

  /**
   * Eases a motorbike's sideways shift toward what the vehicles near it in its lane need (those it can filter past, from
   * 6 m behind to 14 m ahead), and back to the lane centre once they are behind it. True while it is filtering.
   */
  private filterLateral(a: TrafficCar, lanes: Map<number, TrafficCar[]>, dt: number): boolean {
    if (a.type !== 'motorbike') return false;
    let target = 0;
    for (const b of lanes.get(laneKey(a.edge, a.forward)) ?? []) {
      if (b === a) continue;
      const ds = b.s - a.s;
      if (ds < -FILTER_BEHIND_M || ds > FILTER_AHEAD_M) continue;
      const need = this.filterOffset(a, b);
      if (need !== undefined) target = Math.max(target, need);
    }
    const step = FILTER_LATERAL_MS * dt;
    a.lat += Math.max(-step, Math.min(step, target - a.lat));
    return target > 0 || a.lat > 0.05;
  }
}

/** Distance from p to segment ab in XZ. */
function segmentDistance(p: XZ, a: XZ, b: XZ): number {
  const dx = b.x - a.x; const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return hyp(a.x + dx * t - p.x, a.z + dz * t - p.z);
}

export interface TrafficViewOptions extends Partial<TrafficOptions> {
  /** Only vehicles this close to the player get a kinematic collider, m. */
  colliderRadius?: number;
  /** Ground height under a point (world Y), when known; otherwise the height interpolated between nav nodes is used. */
  groundY?: (x: number, z: number) => number | undefined;
  /** The paper the vehicles and their drivers are printed on (the look's textures). Without it no vehicles are drawn. */
  paper?: PaperTextures;
  /** Hides a vehicle that is out of view as a whole (its hundred cards are then not visited). */
  cull?: DynamicCull;
  /**
   * Where the lens stands and its focal length in pixels (see `focalPx`), read once a step: a vehicle small on screen is
   * drawn as one mesh standing still, one of a few pixels not at all, one past the shadow distance throws no shadow.
   * Without it every vehicle is drawn in full.
   */
  eye?: () => Eye | undefined;
}

/** A lens, for the level of detail of the traffic: its place and its focal length in pixels. */
export interface Eye { x: number; y: number; z: number; focalPx: number }

/** A vehicle reaches this far from its origin (a bus, 12 m long) and stands this tall, m: what it is culled by. */
export const VEHICLE_REACH_M = 8;
export const VEHICLE_HEIGHT_M = 4;
const COLLIDER_RADIUS_M = 60;
const COLLIDER_HYSTERESIS_M = 5;
const MAX_SUBSTEP_S = 0.05;
const TURN_RATE = 4; // rad/s, visual heading easing at corners
const ROAD_LIFT_M = 0.08;
const STEER_EASE = 12; // 1/s, front wheel angle easing
const ROLL_PER_LATERAL = 0.0145; // rad of body roll per m/s^2 of lateral acceleration (yaw rate x speed)
const ROLL_MAX = 3 * (Math.PI / 180); // body roll on turns, at most 3 degrees (decision 6)
const ROLL_EASE = 6; // 1/s
/** The drivers of cars: a seeded bust of one of these kinds (the school kind is for pedestrians, not drivers). */
const DRIVER_KINDS: readonly PuppetKind[] = ['kurta', 'jeans', 'sari'];

interface WheelState { spin: number; steer: number }
/** What one traffic vehicle looks like: its paper rig, its driver and its body roll. */
interface CarView {
  rig: VehicleRig; roll: number; wheel: WheelState;
  /** Its far mesh and casters (none when its cards could not be merged: then it is always drawn in full). */
  lod?: VehicleLod; level: LodLevel; shadow: boolean;
}

/** Set a vehicle's hinges (its wheels' steer and spin, its body's roll) from the numbers its view keeps. */
function poseView(view: CarView): void {
  if (view.level !== 'full') return; // drawn far, it stands still
  setWheels(view.rig, view.wheel.steer, view.wheel.spin);
  setRoll(view.rig, view.roll);
}

/**
 * Renders the traffic simulation: one paper vehicle per car (a clone of the cached template of its type and seeded
 * variant, with a seated driver), placed on the lane centre, its wheels spinning with the speed and steering through
 * bends, its body rolling into turns; plus kinematic colliders for the vehicles near the player. No dynamic bodies:
 * traffic moves kinematically along edges.
 */
export class Traffic {
  readonly sim: TrafficSim;
  private views = new Map<number, CarView>();
  private headings = new Map<number, number>();
  private colliderRadius: number;
  private groundY?: (x: number, z: number) => number | undefined;
  private paper?: PaperTextures;
  private up = new THREE.Vector3(0, 1, 0);

  /**
   * `physics`: the on-call rigid-body world. Traffic moves along its edges without it; only once it is up (a vehicle is being
   * driven) do the cars near the player also get kinematic boxes in it, so the player's vehicle can hit them.
   */
  private cull?: DynamicCull;
  private eye?: () => Eye | undefined;

  constructor(private scene: THREE.Scene, private physics: PhysicsHost, graph: NavGraph, private tunings: Record<VehicleType, VehicleTuning>, opts: TrafficViewOptions = {}) {
    const { colliderRadius = COLLIDER_RADIUS_M, groundY, paper, cull, eye, ...simOpts } = opts;
    this.cull = cull;
    this.eye = eye;
    this.colliderRadius = colliderRadius;
    this.groundY = groundY;
    this.paper = paper;
    this.sim = new TrafficSim(graph, tunings, simOpts);
    this.sim.onDespawn = (a) => { this.dropCollider(a.id); this.dropView(a.id); this.headings.delete(a.id); };
  }

  /** A vehicle's paper rig with its seated driver (a bust in a car, the full rider on a motorbike). */
  private createView(a: TrafficCar): CarView | undefined {
    if (!this.paper) return undefined;
    // a vehicle whose cards are not built yet is printed in the worker first; it shows when they are
    const variant = variantOf(a.id);
    if (prints.available && !hasVehicleTemplate(a.type, variant, this.paper)) { void prepareVehicle(a.type, variant, this.paper, this.tunings[a.type]); return undefined; }
    const twoWheeler = TWO_WHEELERS.includes(a.type);
    const driverKind: PuppetKind = twoWheeler ? 'rider' : DRIVER_KINDS[hashSeed(a.id) % DRIVER_KINDS.length]!;
    if (prints.available && !hasPuppetTemplate(driverKind, this.paper, !twoWheeler)) { void preparePuppet(driverKind, this.paper, !twoWheeler); return undefined; }
    const rig = instantiateVariant(a.type, variant, this.paper, this.tunings[a.type]);
    const driver = twoWheeler
      ? driverClone('rider', 'bike', this.paper, false)
      : driverClone(driverKind, 'car', this.paper, true);
    driver.position.copy(seatOffset(a.type));
    rig.seatFrame.add(driver);
    this.scene.add(rig.root);
    const view: CarView = { rig, roll: 0, wheel: { spin: 0, steer: 0 }, lod: attachLod(rig), level: 'full', shadow: true };
    // out of view the wheels and the roll are kept as numbers only: the cull sets the hinges when the vehicle comes into view
    this.cull?.add(rig.root, VEHICLE_REACH_M, VEHICLE_HEIGHT_M, () => poseView(view));
    this.views.set(a.id, view);
    return view;
  }

  private dropView(id: number): void {
    const v = this.views.get(id);
    if (!v) return;
    this.cull?.remove(v.rig.root);
    this.scene.remove(v.rig.root); // the clones' geometry and materials are shared, nothing to dispose
    this.views.delete(id);
  }

  get count(): number { return this.sim.cars.length; }

  /** Advance by dt seconds of simulated time around the player, then sync the vehicles and colliders. Traffic stops for the obstacles (default: the player). */
  update(dt: number, player: XZ, obstacles: readonly XZ[] = [player]): void {
    const n = Math.max(1, Math.ceil(dt / MAX_SUBSTEP_S));
    for (let i = 0; i < n; i++) this.sim.step(dt / n, player, obstacles);
    const turnDt = Math.max(dt, 1 / 60);
    const eye = this.eye?.();
    for (const a of this.sim.cars) {
      const t = this.tunings[a.type];
      const view = this.views.get(a.id) ?? this.createView(a);
      const ground = this.groundY?.(a.x, a.z);
      const y = (ground !== undefined && Number.isFinite(ground) ? ground : a.y) + ROAD_LIFT_M;
      let yaw = this.headings.get(a.id) ?? a.yaw;
      const d = Math.atan2(Math.sin(a.yaw - yaw), Math.cos(a.yaw - yaw));
      const turn = Math.sign(d) * Math.min(Math.abs(d), TURN_RATE * turnDt);
      yaw += turn;
      this.headings.set(a.id, yaw);
      const yawRate = turn / turnDt;
      if (view) {
        const root = view.rig.root;
        root.position.set(a.x, y, a.z);
        if (root.rotation.y !== yaw) root.rotation.y = yaw;
        const ws = view.wheel;
        ws.spin = spinStep(ws.spin, a.v, dt, t.wheelRadius);
        const wheelbase = this.wheelbase(a.type);
        ws.steer += (steerAngle(wheelbase, yawRate, a.v) - ws.steer) * Math.min(1, dt * STEER_EASE);
        const target = Math.max(-ROLL_MAX, Math.min(ROLL_MAX, yawRate * a.v * ROLL_PER_LATERAL));
        view.roll += (target - view.roll) * Math.min(1, turnDt * ROLL_EASE);
        if (eye) this.detail(view, a.type, Math.hypot(a.x - eye.x, y - eye.y, a.z - eye.z), eye.focalPx);
        if (!this.cull?.isHidden(root)) poseView(view);
      }
      this.syncCollider(a, y + this.colliderY(a.type), yaw, player);
    }
  }

  /** Set a vehicle's level of detail and its shadow for its distance from the lens. */
  private detail(view: CarView, type: VehicleType, distance: number, focal: number): void {
    const { lod, rig } = view;
    if (!lod) return;
    const level = nextLevel(view.level, projectedPx(this.tunings[type].length, distance, focal));
    if (level !== view.level) {
      const wasOff = view.level === 'off';
      view.level = level;
      if (level === 'off' || wasOff) {
        if (this.cull) this.cull.setAway(rig.root, level === 'off'); // the cull steps over it, and poses it when it is back
        else rig.root.visible = level !== 'off';
      }
      if (level !== 'off') setLevel(rig, lod, level);
    }
    const shadow = castsShadow(view.shadow, distance);
    if (shadow !== view.shadow) { view.shadow = shadow; setShadow(lod, shadow); }
  }

  /** Front-to-rear axle distance of a type, m (the bicycle model's wheelbase). */
  private wheelbase(type: VehicleType): number {
    const t = this.tunings[type];
    const front = t.frontAxle ?? t.length / 2 - Math.max(0.35, t.wheelRadius * 1.6);
    return front + (t.rearAxle ?? front) || 1;
  }

  /** Chassis centre above the road, for the collider. */
  private colliderY(type: VehicleType): number {
    const t = this.tunings[type];
    return t.suspensionRestLength + t.wheelRadius + t.height / 2 - 0.1;
  }

  /** Number of vehicles that currently have a collider (debug). */
  get colliderCount(): number { return this.physics.boxes?.size ?? 0; }

  /** The cars within `r` metres of (x, z), as the ground boxes a walker is stopped by (their drawn pose). */
  boxesNear(x: number, z: number, r: number): GroundBox[] {
    const out: GroundBox[] = [];
    for (const a of this.sim.cars) {
      const reach = r + a.length / 2;
      if (Math.abs(a.x - x) > reach || Math.abs(a.z - z) > reach) continue;
      const t = this.tunings[a.type];
      const view = this.views.get(a.id);
      out.push({ x: a.x, z: a.z, yaw: this.headings.get(a.id) ?? a.yaw, halfWidth: t.width / 2, halfLength: t.length / 2, top: (view ? view.rig.root.position.y : a.y) + t.height + 0.2 });
    }
    return out;
  }

  private syncCollider(a: TrafficCar, cy: number, yaw: number, player: XZ): void {
    const boxes = this.physics.boxes;
    if (!boxes) return; // the world is not loaded: nothing is driven, nothing to hit
    const d = hyp(a.x - player.x, a.z - player.z);
    const has = boxes.has(a.id);
    if (!has && d > this.colliderRadius) return;
    if (has && d > this.colliderRadius + COLLIDER_HYSTERESIS_M) { boxes.drop(a.id); return; }
    const t = this.tunings[a.type];
    boxes.put(a.id, a.x, cy, a.z, yaw, t.width / 2, t.height / 2, t.length / 2);
  }

  private dropCollider(id: number): void { this.physics.boxes?.drop(id); }

  dispose(): void {
    for (const id of new Set([...this.sim.cars.map((c) => c.id), ...this.views.keys()])) { this.dropCollider(id); this.dropView(id); }
  }
}
