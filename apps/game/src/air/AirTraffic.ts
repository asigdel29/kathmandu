/**
 * Air traffic: the live aircraft over the valley as paper planes, the airfield they use, the tags over them and the
 * feed's health. Owns the poller (LiveFlights), the planes in range, the DOM tags and the Tribhuvan airfield.
 *
 * Time: the feed is real time, but every frame the game asks for is on its own clock. `update(dt, simTime, focus)`
 * runs the aircraft at `t0 + simTime`, where t0 is the wall clock at start (live) or the fixture's own time, so a
 * captured frame (`restart(); step(T)`) shows the same aircraft every run when it is fed a fixture (`?flights=<url>`).
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M } from '@ktm/geo';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import type { PaperMaterials } from '../paper/materials.ts';
import { Airfield, AERODROME_ELEVATION_M, sheetLift } from './airfield.ts';
import type { TerrainTile } from './airfieldMesh.ts';
import { airlinePrefix } from './classify.ts';
import { guardGrid, type HeightAt } from './ground.ts';
import { LiveFlights, type LiveAircraft, type RouteInfo } from './LiveFlights.ts';
import { AIR_SCALE, Plane } from './paperPlane.ts';
import { MAX_TAGS, TAG_HIDE_ABOVE_M, TagLayer } from './tags.ts';
import { airfieldCentre, snapToAirfield } from './tia.ts';
import type { FlightsResponse } from './types.ts';

/** Planes farther than this from the look-at point are not built (the lens shows nothing beyond ~70 m of ground). */
export const RENDER_RANGE_M = 900;
/** Tags are shown for planes within this distance of the camera's look-at point. */
export const TAG_RANGE_M = 450;
/** The player is "far" from the airport (idle polling) beyond this many metres from it. */
export const IDLE_RANGE_M = 12_000;

export interface AirHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  paper: PaperTextures;
  materials: PaperMaterials;
  /** Terrain elevation (metres above sea level) at (x, z), or undefined where no tile is loaded. */
  heightAt(x: number, z: number): number | undefined;
  /** A number that changes when terrain tiles are added or removed. */
  loadedTiles(): number;
  /** The terrain tiles near the airfield (their id and height grid): with it the airfield's sheets are made in a worker. */
  terrain?(): TerrainTile[];
}

export interface AirOptions {
  enabled: boolean;
  /** A recorded response to play instead of the live feed (`?flights=<url>`); its routes (`routes`) replace the lookups. */
  fixtureUrl?: string;
  /** Wall clock, ms: the live clock's start (tests and captures pass their own). */
  nowMs?: number;
}

interface FixtureFile extends FlightsResponse { routes?: Record<string, RouteInfo> }

interface Live { plane: Plane; hex: string; lastSeen: number; leaving: boolean }

export interface AirDebug { enabled: boolean; aircraft: number; planes: number; tags: number; healthDown: boolean; fixture: boolean; callsigns: string[]; /** Where each aircraft is now (world metres; y is the height above the valley floor datum). */ positions: { callsign: string; x: number; y: number; z: number; phase: string }[]; terminals: number; airfield: boolean; mode: string }

const _v = new THREE.Vector3();

export class AirTraffic {
  readonly flights: LiveFlights;
  readonly airfield: Airfield;
  readonly debug: AirDebug = { enabled: false, aircraft: 0, planes: 0, tags: 0, healthDown: false, fixture: false, callsigns: [], positions: [], terminals: 0, airfield: false, mode: 'stopped' };
  private readonly planes = new Map<string, Live>();
  private readonly tags: TagLayer;
  private readonly group = new THREE.Group();
  private readonly t0: number;
  private fixture: FixtureFile | undefined;
  private fixtureReady: Promise<void> = Promise.resolve();
  private enabled: boolean;
  private followed: string | null = null;
  private lastNow = 0;
  private simTime = 0;
  private lastFocus = new THREE.Vector3();
  private readonly centre = airfieldCentre();
  /** The host's terrain height, answering undefined (not an error) for aircraft beyond the world grid. */
  private readonly heightAt: HeightAt;

  constructor(private readonly host: AirHost, private readonly opts: AirOptions, ui: HTMLElement = document.body) {
    this.heightAt = guardGrid((x, z) => host.heightAt(x, z));
    this.enabled = opts.enabled;
    this.t0 = opts.nowMs ?? Date.now();
    this.group.name = 'air-traffic';
    host.scene.add(this.group);
    this.airfield = new Airfield(host.scene, host.materials, host.paper);
    const fixtureMode = !!opts.fixtureUrl;
    this.flights = new LiveFlights({
      snapGround: snapToAirfield,
      ...(fixtureMode ? { poll: false, routeEndpoint: null } : {}),
    });
    this.tags = new TagLayer(ui, (hex) => this.follow(this.followed === hex ? null : hex));
    this.debug.fixture = fixtureMode;
    if (fixtureMode) this.fixtureReady = this.loadFixture(opts.fixtureUrl!);
    if (this.enabled) this.flights.start(this.t0);
    else this.flights.start(this.t0), this.flights.stop();
    addEventListener('visibilitychange', () => this.flights.setIdle(document.hidden));
  }

  /** Resolves once a fixture (if any) has been read and played in. */
  get ready(): Promise<void> { return this.fixtureReady; }
  get nowMs(): number { return this.t0 + this.simTime * 1000; }

  private async loadFixture(url: string): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`flights fixture ${url}: ${res.status}`);
    this.fixture = (await res.json()) as FixtureFile;
    this.playFixture();
  }

  private playFixture(): void {
    const f = this.fixture; if (!f) return;
    const now = this.t0;
    this.flights.ingest(f, now);
    for (const [cs, r] of Object.entries(f.routes ?? {})) this.flights.setRoute(cs, r, now);
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) this.flights.start(this.nowMs); else this.flights.stop();
    if (!on) this.clearPlanes();
  }
  get isEnabled(): boolean { return this.enabled; }

  follow(hex: string | null): void { this.followed = hex; this.flights.follow(hex); }

  /** No feed: nothing on the screen says so but a line in the layers card (air/layers.css). */
  private feedDown(down: boolean): void {
    if (this.debug.healthDown !== down) document.body.classList.toggle('air-down', down);
    this.debug.healthDown = down;
  }

  private clearPlanes(): void {
    for (const l of this.planes.values()) this.group.remove(l.plane.root);
    this.planes.clear();
    this.tags.show([], true);
    this.feedDown(false);
  }

  /** The capture hook's restart: planes fold flat, the clock returns to its start, a fixture plays again from its first fix. */
  restart(): void {
    this.clearPlanes();
    this.simTime = 0; this.lastNow = 0;
    this.airfield.rearm();
    if (this.fixture) { this.flights.reset(); this.playFixture(); }
  }

  /** One frame: `dt` seconds on the game clock, `simTime` the clock itself, `focus` where the camera looks. */
  update(dt: number, simTime: number, focus: THREE.Vector3): void {
    this.simTime = simTime; this.lastFocus.copy(focus);
    const now = this.nowMs;
    this.airfield.sync(focus, this.host.loadedTiles(), this.heightAt, this.host.terrain && (() => this.host.terrain!()));
    this.airfield.update(dt);
    this.debug.airfield = this.airfield.built; this.debug.terminals = this.airfield.pieces;
    this.debug.enabled = this.enabled;
    if (!this.enabled) { this.debug.aircraft = 0; this.debug.planes = 0; this.debug.tags = 0; this.debug.mode = 'stopped'; return; }

    const far = Math.hypot(focus.x - this.centre.x, focus.z - this.centre.z) > IDLE_RANGE_M;
    this.flights.setIdle(far || document.hidden);
    this.flights.tick(now);
    const list = this.flights.aircraft(now);
    const hs = this.flights.health(now);
    this.debug.aircraft = list.length; this.debug.mode = hs.mode;
    this.debug.callsigns = list.map((a) => a.callsign || a.hex);
    this.debug.positions = list.map((a) => ({ callsign: a.callsign || a.hex, x: Math.round(a.x), y: Math.round(a.altM - BASE_ELEVATION_M), z: Math.round(a.z), phase: a.phase }));
    this.feedDown(!this.debug.fixture && !hs.ok);

    // planes in range stand up; ones that left (or left the feed) fold flat and go
    const seen = new Set<string>();
    const shown: { a: LiveAircraft; x: number; y: number; followed: boolean; d: number }[] = [];
    const camera = this.host.camera;
    const hidden = camera.position.y + BASE_ELEVATION_M > TAG_HIDE_ABOVE_M;
    for (const a of list) {
      const gy = (this.heightAt(a.x, a.z) ?? AERODROME_ELEVATION_M) - BASE_ELEVATION_M;
      const y = a.onGround ? gy + Math.max(0.4, sheetLift(a.x, a.z) - 0.14) : Math.max(gy + 3, a.altM - BASE_ELEVATION_M - 2);
      const d = Math.hypot(a.x - focus.x, a.z - focus.z, y - focus.y);
      if (d > RENDER_RANGE_M && !this.planes.has(a.hex)) continue;
      seen.add(a.hex);
      let live = this.planes.get(a.hex);
      if (!live) {
        const plane = new Plane(a.hex, a.cls, airlinePrefix(a.callsign), a.wingspanM, this.host.paper);
        plane.setOpen(true, simTime);
        this.group.add(plane.root);
        live = { plane, hex: a.hex, lastSeen: simTime, leaving: false };
        this.planes.set(a.hex, live);
      }
      live.lastSeen = simTime;
      const inRange = d <= RENDER_RANGE_M * 1.15;
      if (inRange && live.leaving) { live.leaving = false; live.plane.setOpen(true, simTime); }
      if (!inRange && !live.leaving) { live.leaving = true; live.plane.setOpen(false, simTime); }
      this.place(live.plane, a, y, gy);
      if (inRange && d <= TAG_RANGE_M * 2) {
        // the tag's anchor: just above the fin
        _v.set(a.x, y + live.plane.gearHeight + a.wingspanM * AIR_SCALE * 0.3, a.z).project(camera);
        if (_v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05) shown.push({ a, x: (_v.x * 0.5 + 0.5) * innerWidth, y: (-_v.y * 0.5 + 0.5) * innerHeight - 10, followed: a.hex === this.followed, d });
      }
    }
    for (const [hex, live] of this.planes) {
      if (!seen.has(hex) && !live.leaving) { live.leaving = true; live.plane.setOpen(false, simTime); }
      live.plane.pose(dt, simTime);
      if (live.leaving && live.plane.folded) { this.group.remove(live.plane.root); this.planes.delete(hex); }
    }
    shown.sort((p, q) => p.d - q.d);
    this.tags.show(shown.slice(0, MAX_TAGS), hidden);
    this.debug.planes = this.planes.size; this.debug.tags = this.tags.visibleCount;
    this.lastNow = now;
  }

  /** Position, heading, pitch and gear of one plane. */
  private place(plane: Plane, a: LiveAircraft, y: number, groundY: number): void {
    const r = plane.root;
    r.position.set(a.x, y, a.z);
    // the model's nose is +Z; heading is clockwise from north (north = -Z)
    r.rotation.order = 'YXZ';
    r.rotation.y = Math.PI - (a.headingDeg * Math.PI) / 180;
    const gs = Math.max(20, a.speedMs);
    r.rotation.x = a.onGround ? 0 : -Math.max(-0.14, Math.min(0.2, Math.atan2(a.vsMs, gs)));
    plane.setGear(a.onGround || (y - groundY < 160 && a.vsMs <= 1));
  }

  dispose(): void { this.clearPlanes(); this.airfield.dispose(); this.tags.dispose(); this.group.removeFromParent(); }
}
