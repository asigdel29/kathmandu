/**
 * The street's living things, all paper: pigeons that sit on the roofs and scatter from the hero, a street dog that
 * trots and lies down, a cow that stands in the lane and grazes (traffic stops for it), kites overhead with a small
 * shadow on the page by day, moths round the lamps at night, incense curling off the shrines, dust and marigold petals
 * on the air. Sizes and speeds are metres (the kit's life module takes them in hero heights: H = 1.7 m).
 *
 * Deterministic: everything seeded and advanced by update(dt) only, so `restart(); step(T)` repeats. The creatures are
 * billboards that turn to the camera about the vertical axis and flip to face the way they go, so a card is never seen
 * edge-on.
 */
import * as THREE from 'three';
import { createLife, type Life, type LifeKind } from './lib/paper-life.js';
import type { PaperMaterials } from './index.ts';
import type { PropsRenderer, PropSite } from '../world/PropsRenderer.ts';
import { isDrivable, type NavGraph, type GraphEdge } from '../traffic/NavGraph.ts';
import { laneCentre } from '../traffic/lane.ts';
import { flattenCards } from './flatten.ts';
import { hash2 } from './props/meta.ts';
import { buildCreature, buildKite, buildPigeonBody, buildPigeonWing, STREET_KITES, STREET_PIGEONS } from './props/animals.ts';
import { prints } from './prints/service.ts';
import type { CreatureName } from './prints/jobs.ts';
import type { PrintRecord } from './prints/replay.ts';
import { INK } from './props/ink.ts';

const H = 1.7;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const rngFor = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const PIGEONS = STREET_PIGEONS;
const PIGEON_ALERT_M = 13;
const PIGEON_SCALE = 2.0;
const PIGEON_FLIGHT_S = 6.5;
const KITES = STREET_KITES;
const KITE_CELL_M = 64;
const KITE_HEIGHT_M = 15;
const PERCH_TYPES = ['rooftop_clutter', 'water_tank', 'parapet_pots', 'rebar', 'shrine'] as const;
const DOG_SCALE = 0.8;
const COW_SCALE = 1.0;
/** Creature cards lean back a little from the camera so the long lens sees their faces, not a foreshortened sliver. */
const CARD_LEAN = 0.32;

interface Pigeon {
  g: THREE.Group; flip: THREE.Group; wing: THREE.Object3D;
  home: THREE.Vector3; key: string; face: number;
  fly: number;       // -1 perched, else the flight's u in 0..1
  wait: number;      // takeoff delay, then the cool-down after landing
  dir: number; reach: number; side: number; phase: number;
  last: THREE.Vector3;
}

interface Creature { anchor: THREE.Group; node: THREE.Group; flip: THREE.Group; local: THREE.Vector3; kind: LifeKind; still: number; prev: THREE.Vector2 }

export class StreetLife {
  private life: Life;
  private t = 0;
  private night = 0;
  private camRight = new THREE.Vector3(1, 0, 0);
  private pigeons: Pigeon[] = [];
  private pigeonSeen = 0;
  private kites: { g: THREE.Group; shadow: THREE.Mesh; slot: number }[] = [];
  private smoke: [number, number, number][] = [];
  private moths: LifeKind;
  private mothAnchors: [number, number][] = [];
  private mothKey = '';
  private mothAcc = 99;
  private dog?: Creature;
  private cow?: Creature & { edge?: GraphEdge };
  private dogDog = { stand: null as THREE.Object3D | null, lie: null as THREE.Object3D | null };
  private acc = { pigeons: 99, creatures: 99, smoke: 99 };
  private ctx: { paper: PaperMaterials['paper']; seed: number; variant: number };
  /** The creatures' prints, drawn in the print worker: asked for the first time one is needed, taken once they are in. */
  private printed = new Map<CreatureName, PrintRecord[] | null>();

  constructor(
    private scene: THREE.Scene, private camera: THREE.Camera, mats: PaperMaterials,
    private props: PropsRenderer, private graph: NavGraph,
    private groundY: (x: number, z: number) => number | undefined, private key: THREE.DirectionalLight,
    /** The printed ground the dog and the cow stand on (`groundY` is the smooth ground, for the things in the air). */
    private feetY: (x: number, z: number) => number | undefined,
  ) {
    this.ctx = { paper: mats.paper, seed: 1, variant: 0 };
    const life = this.life = createLife({ scene, camera, heroHeight: H, seed: 11, wind: [0.94, 0.34], box: { w: 30, d: 28, h: 7 }, groundY });
    // dust on the lane, blown along the wind; marigold petals from the garlands
    life.motes({ count: 50, colors: ['#cdb48c', '#c2a77c', '#d8c4a0'], cut: 'disc', size: [0.03, 0.055], speed: [0.35, 0.8], height: [0.05, 0.9], day: 1, night: 0.35 });
    life.fallers({ count: 18, colors: [INK.marigold, INK.marigoldLight, INK.flagRed], cut: 'petal', size: [0.1, 0.16], fall: [0.25, 0.45], sway: 0.35, tumble: 1.1, land: 6, day: 1, night: 0.4 });
    // incense off the shrines (the emitters move to the nearest shrines)
    for (let i = 0; i < 4; i++) this.smoke.push([0, -1e4, 0]);
    life.puffs({ at: this.smoke, perEmitter: 3, life: 5, rise: 0.4, size: [0.1, 0.26], drift: 0.25, wobble: 0.08, colors: ['#f3e8d2', '#ece0c8'], day: 1, night: 1 });
    // moths at the lamps, at night only: dark umber wings (the lamp's pool lights them to warm brown) so they read against the bright glow
    this.moths = life.flyers({ count: 36, colors: ['#2F2218', '#3B2A1D', '#4A3626', '#7A5C3A'], size: 0.17, roam: 0.8, height: [3.2, 4.1], flap: 9, anchors: this.mothAnchors, day: 0, night: 1 });
    this.moths.day = 0; this.moths.night = 0; // hidden until a lamp has been found

    this.buildPigeons();
    this.buildKites();
  }

  // ---- building ------------------------------------------------------------------------------------------------------

  private buildPigeons(): void {
    for (let i = 0; i < PIGEONS; i++) {
      const c = { ...this.ctx, seed: 90 + i, variant: i };
      const body = buildPigeonBody(c), wing = buildPigeonWing(c);
      wing.position.set(0.02, 0.27, 0.03);
      const flip = new THREE.Group(); flip.add(body, wing); flip.scale.setScalar(PIGEON_SCALE); flip.rotation.x = -CARD_LEAN;
      const g = new THREE.Group(); g.add(flip); g.visible = false;
      flattenCards(g, this.ctx.paper); // each card one draw, the bird one material
      this.scene.add(g);
      this.pigeons.push({ g, flip, wing, home: new THREE.Vector3(), key: '', face: i % 2 ? 1 : -1, fly: -1, wait: 0, dir: 0, reach: 6, side: 1, phase: i * 1.3, last: new THREE.Vector3() });
    }
  }

  private buildKites(): void {
    const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.6, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
    for (let i = 0; i < KITES; i++) {
      const g = buildKite({ ...this.ctx, seed: 140 + i, variant: i });
      g.traverse((o) => { o.userData.noCount = true; });
      flattenCards(g, this.ctx.paper);
      g.visible = false; this.scene.add(g);
      // its shadow on the page: a soft blot in the world's shadow colour
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#4a2f3a', alphaMap: tex, transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -1; shadow.visible = false; shadow.userData.noCount = true;
      this.scene.add(shadow);
      this.kites.push({ g, shadow, slot: -1 });
    }
  }

  /** A billboard creature: an anchor that moves with the tiles, a node the life kit walks about it, a card that flips. */
  private creature(cards: THREE.Object3D[], opts: Record<string, unknown>, scale: number): Creature {
    const anchor = new THREE.Group(), node = new THREE.Group(), flip = new THREE.Group();
    for (const c of cards) flip.add(c);
    flip.scale.setScalar(scale); flip.rotation.x = -CARD_LEAN; node.add(flip); anchor.add(node); anchor.visible = false;
    flattenCards(anchor, this.ctx.paper);
    this.scene.add(anchor);
    const local = new THREE.Vector3();
    const kind = this.life.critter(node, { ...opts, card: flip, hero: local });
    return { anchor, node, flip, local, kind, still: 0, prev: new THREE.Vector2() };
  }

  // ---- finding places ---------------------------------------------------------------------------------------------------

  private sitesNear(types: readonly string[], focus: THREE.Vector3, max: number, minD = 0, maxD = 70): PropSite[] {
    const out: { s: PropSite; d: number }[] = [];
    const near = { x: focus.x, z: focus.z, r: maxD };
    for (const type of types) for (const s of this.props.sites(type, near)) {
      const d = Math.hypot(s.x - focus.x, s.z - focus.z);
      if (d >= minD && d <= maxD) out.push({ s, d });
    }
    out.sort((a, b) => a.d - b.d || a.s.x - b.s.x || a.s.z - b.s.z);
    return out.slice(0, max).map((o) => o.s);
  }

  private assignPigeons(focus: THREE.Vector3): void {
    const sites = this.sitesNear(PERCH_TYPES, focus, PIGEONS / 2 + 2, 6, 75);
    const keys = new Map<string, PropSite>();
    for (const s of sites) keys.set(`${Math.round(s.x)}:${Math.round(s.z)}`, s);
    const load = new Map<string, number>();
    for (const p of this.pigeons) if (p.key && keys.has(p.key)) load.set(p.key, (load.get(p.key) ?? 0) + 1);
    for (const p of this.pigeons) {
      if (p.fly >= 0) continue;
      if (p.key && keys.has(p.key)) continue;     // its roof is still near
      p.key = '';
      for (const [k, s] of keys) {
        const n = load.get(k) ?? 0;
        const s0 = keys.get(k)!; if (n >= (s0.type === 'shrine' ? 3 : 2)) continue;
        load.set(k, n + 1); p.key = k;
        const ca = Math.cos(s.rotY), sa = Math.sin(s.rotY), side = [-1.3, 1.5, 0.1][n]!, out = n === 2 ? 1.9 : 0.9;
        const gy = this.groundY(s.x, s.z);
        p.home.set(s.x + side * ca * s.scale + out * sa, Number.isFinite(s.y) ? s.y : (gy ?? 0), s.z - side * sa * s.scale + out * ca);
        p.face = hash2(s.x, s.z, 70 + n) > 0.5 ? 1 : -1; p.wait = 1 + hash2(s.x, s.z, 80 + n) * 3;
        break;
      }
      p.g.visible = p.key !== '';
      if (p.key) { p.g.position.copy(p.home); p.last.copy(p.home); }
    }
  }

  private pickCow(focus: THREE.Vector3): { edge: GraphEdge; x: number; z: number } | null {
    let best: { edge: GraphEdge; x: number; z: number; score: number } | null = null;
    this.camera.updateMatrixWorld();
    for (const e of this.graph.edges()) {
      if (!isDrivable(e) || e.length < 12) continue;
      const a = this.graph.node(e.from), b = this.graph.node(e.to);
      if (!a || !b) continue;
      const c = laneCentre(a, b, 0.5, e.width);
      const d = Math.hypot(c.x - focus.x, c.z - focus.z);
      if (d < 8 || d > 70) continue;
      // prefer the lanes ahead of the camera, so the cow is a thing to see rather than a thing behind the view
      const ndc = new THREE.Vector3(c.x, focus.y, c.z).project(this.camera);
      const off = ndc.z > 1 ? 4 : Math.max(0, Math.abs(ndc.x) - 0.6) * 5 + Math.max(0, Math.abs(ndc.y - 0.1) - 0.45) * 5;
      const score = Math.abs(d - 24) * 0.4 + hash2(c.x, c.z, 5) * 4 + off * 8;
      if (!best || score < best.score) best = { edge: e, x: c.x, z: c.z, score };
    }
    return best;
  }

  // ---- stepping ---------------------------------------------------------------------------------------------------------------

  restart(focus: THREE.Vector3): void {
    this.t = 0;
    this.life.reset(focus);
    for (const p of this.pigeons) { p.fly = -1; p.wait = 1 + hash2(p.home.x, p.home.z, 9) * 3; p.g.position.copy(p.home); }
    this.acc.pigeons = this.acc.creatures = this.acc.smoke = 99; this.mothAcc = 99; this.mothKey = '';
  }

  /** `focus` is what the view is centred on (the hero, or a held camera target): the creatures live around it; `hero` is who they shy from. */
  /** Where the cow stands, for traffic to stop at (world XZ). */
  obstacles(): { x: number; z: number }[] {
    if (!this.cow?.anchor.visible) return [];
    return [{ x: this.cow.anchor.position.x + this.cow.node.position.x, z: this.cow.anchor.position.z + this.cow.node.position.z }];
  }

  update(dt: number, focus: THREE.Vector3, night: number, hero: THREE.Vector3 = focus): void {
    this.t += dt;
    this.night = THREE.MathUtils.clamp(night, 0, 1);
    this.camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize();
    this.life.setNight(this.night);
    this.acc.pigeons += dt; this.acc.creatures += dt; this.acc.smoke += dt; this.mothAcc += dt;
    if (this.acc.smoke >= 1) { this.acc.smoke = 0; this.placeSmoke(focus); }
    if (this.mothAcc >= 1) { this.mothAcc = 0; this.placeMoths(focus); }
    if (this.acc.pigeons >= 0.7) { this.acc.pigeons = 0; this.assignPigeons(focus); }
    if (this.acc.creatures >= 1.5) { this.acc.creatures = 0; this.placeCreatures(focus); }
    // the creatures see the hero in their own frame
    for (const c of [this.dog, this.cow]) if (c) c.local.set(hero.x - c.anchor.position.x, 0, hero.z - c.anchor.position.z);
    this.life.update(dt, focus);
    this.facing(this.dog, dt); this.facing(this.cow, dt);
    this.pigeonsStep(dt, hero);
    this.kitesStep(focus);
  }

  private placeSmoke(focus: THREE.Vector3): void {
    const shrines = this.sitesNear(['shrine'], focus, this.smoke.length, 0, 70);
    this.smoke.forEach((e, i) => {
      const s = shrines[i];
      if (!s) { e[1] = -1e4; return; }
      e[0] = s.x + Math.sin(s.rotY) * 0.3 * s.scale; e[1] = s.y + 1.9 * s.scale; e[2] = s.z + Math.cos(s.rotY) * 0.3 * s.scale;
    });
  }

  private placeMoths(focus: THREE.Vector3): void {
    const lamps = [...this.props.lamps()].filter((l) => Math.hypot(l.x - focus.x, l.z - focus.z) < 48)
      .sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z)).slice(0, 8);
    const key = lamps.map((l) => l.key).join('|');
    if (key === this.mothKey) return;
    this.mothKey = key;
    this.mothAnchors.length = 0;
    for (const l of lamps) this.mothAnchors.push([l.x, l.z]);
    this.moths.day = 0; this.moths.night = lamps.length ? 1 : 0;
    this.moths.reset(rngFor(this.moths.seed));
  }

  /** A creature built from the prints the worker made for it; undefined while they are still being drawn (the caller tries again), and on the spot where there is no worker. */
  private creatureOf(name: CreatureName): THREE.Object3D | undefined {
    if (!prints.available) return buildCreature(name, this.ctx.paper);
    const have = this.printed.get(name);
    if (have === undefined) {
      this.printed.set(name, null);
      void prints.prepare({ kind: 'creature', name }).then((r) => { this.printed.set(name, r ?? []); this.acc.creatures = 99; });
      return undefined;
    }
    if (have === null) return undefined;
    this.printed.delete(name); // a record is replayed once; the creature is kept
    return have.length ? prints.replay(have, () => buildCreature(name, this.ctx.paper)).result : buildCreature(name, this.ctx.paper);
  }

  private placeCreatures(focus: THREE.Vector3): void {
    // the dog lives by a cart, a shrine or a shopfront; it stays where it is until the street has moved on
    const far = (c?: { anchor: THREE.Group }) => !c || Math.hypot(c.anchor.position.x - focus.x, c.anchor.position.z - focus.z) > 130;
    if (far(this.dog)) {
      // by a shrine or a cart if there is one, else at a shopfront
      const s = this.sitesNear(['shrine', 'vendor_cart'], focus, 1, 6, 45)[0] ?? this.sitesNear(['awning', 'rubbish_pile'], focus, 1, 8, 45)[0];
      if (s) {
        if (!this.dog) {
          const stand = this.dogDog.stand ?? this.creatureOf('dog'), lie = this.dogDog.lie ?? this.creatureOf('dogLying');
          this.dogDog.stand = stand ?? null; this.dogDog.lie = lie ?? null;
          if (!stand || !lie) { this.acc.creatures = 1.4; return; } // still being drawn: the next update looks again
          lie.visible = false;
          this.dog = this.creature([stand, lie], { behaviour: 'pet', roam: 2.4, speed: 0.8, step: 0.3, hop: 0.015, rock: 0.04 }, DOG_SCALE);
        }
        this.dog.anchor.position.set(s.x + Math.cos(s.rotY) * 1.8, s.y, s.z - Math.sin(s.rotY) * 1.8); // the height follows in `facing`
        this.dog.anchor.visible = true;
      }
    }
    const edgeGone = this.cow?.edge?.removed;
    if (!this.cow || edgeGone || far(this.cow)) {
      const c = this.pickCow(focus);
      if (c) {
        if (!this.cow) {
          const body = this.creatureOf('cow');
          if (!body) { this.acc.creatures = 1.4; return; }
          this.cow = this.creature([body], { behaviour: 'graze', roam: 0.35, speed: 0.4, step: 0.5, hop: 0.01, rock: 0.02, notice: 3 }, COW_SCALE);
        }
        this.cow.edge = c.edge;
        this.cow.anchor.position.set(c.x, this.feetY(c.x, c.z) ?? 0, c.z);
        this.cow.anchor.visible = true;
      }
    }
  }

  /** Face the camera about the vertical axis; the dog lies down once it has been still a moment. */
  private facing(c: Creature | undefined, dt: number): void {
    if (!c || !c.anchor.visible) return;
    const wx = c.anchor.position.x + c.node.position.x, wz = c.anchor.position.z + c.node.position.z;
    c.node.rotation.y = Math.atan2(this.camera.position.x - wx, this.camera.position.z - wz);
    c.anchor.position.y = this.feetY(wx, wz) ?? c.anchor.position.y; // it walks: the step under it now
    if (c !== this.dog || !this.dogDog.stand || !this.dogDog.lie) return;
    const moved = Math.hypot(c.node.position.x - c.prev.x, c.node.position.z - c.prev.y);
    c.prev.set(c.node.position.x, c.node.position.z);
    c.still = moved < 0.002 ? c.still + dt : 0;
    const lying = c.still > 2.2;
    this.dogDog.stand.visible = !lying; this.dogDog.lie.visible = lying;
  }

  private pigeonsStep(dt: number, focus: THREE.Vector3): void {
    for (const p of this.pigeons) {
      if (!p.g.visible) continue;
      p.phase += dt;
      if (p.fly < 0) {
        p.wait -= dt;
        const near = Math.hypot(p.home.x - focus.x, p.home.z - focus.z) < PIGEON_ALERT_M;
        if (near && p.wait <= 0) {
          // away from the hero, in an arc that comes back to the same perch
          p.fly = 0; p.dir = Math.atan2(p.home.z - focus.z, p.home.x - focus.x) + (hash2(p.home.x, p.home.z, 3) - 0.5) * 1.2;
          p.reach = 7 + hash2(p.home.x, p.home.z, 4) * 5; p.side = hash2(p.home.x, p.home.z, 6) > 0.5 ? 1 : -1;
        } else if (near && p.wait > 0.5) p.wait = 0.05 + (hash2(p.home.x, p.home.z, 12) * 0.5);
        const peck = Math.max(0, Math.sin(p.phase * 2.1 + p.home.x)) ** 6;
        p.g.position.copy(p.home); p.flip.rotation.z = -0.18 * peck * p.face; p.wing.visible = false;
        p.flip.scale.x = PIGEON_SCALE * p.face;
      } else {
        p.fly += dt / PIGEON_FLIGHT_S;
        if (p.fly >= 1) { p.fly = -1; p.wait = 5 + hash2(p.home.x, p.home.z, 8) * 4; p.g.position.copy(p.home); p.flip.rotation.z = 0; continue; }
        const u = p.fly, s = Math.sin(Math.PI * u), dx = Math.cos(p.dir), dz = Math.sin(p.dir);
        const out = p.reach * s, lat = p.reach * 0.5 * p.side * Math.sin(2 * Math.PI * u);
        p.g.position.set(p.home.x + dx * out - dz * lat, p.home.y + 0.1 + 4.2 * s, p.home.z + dz * out + dx * lat);
        const vx = p.g.position.x - p.last.x, vz = p.g.position.z - p.last.z;
        const side = Math.sign(vx * this.camRight.x + vz * this.camRight.z);
        if (side) p.face = side;
        p.flip.scale.x = PIGEON_SCALE * p.face;
        // the wing beats: tipped toward and away from the lens
        p.wing.visible = true; p.wing.rotation.x = 1.15 * Math.sin(p.phase * 22);
        p.flip.rotation.z = 0.2 * p.face * Math.cos(Math.PI * u);
      }
      p.last.copy(p.g.position);
      p.g.rotation.y = Math.atan2(this.camera.position.x - p.g.position.x, this.camera.position.z - p.g.position.z);
    }
  }

  private kitesStep(focus: THREE.Vector3): void {
    const day = 1 - smooth(0.2, 0.7, this.night);
    const cells: { x: number; z: number; h: number }[] = [];
    const cx = Math.floor(focus.x / KITE_CELL_M), cz = Math.floor(focus.z / KITE_CELL_M);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const h = hash2(cx + i, cz + j, 301);
      if (h < 0.4) continue;
      cells.push({ x: (cx + i + 0.15 + 0.7 * hash2(cx + i, cz + j, 302)) * KITE_CELL_M, z: (cz + j + 0.15 + 0.7 * hash2(cx + i, cz + j, 303)) * KITE_CELL_M, h });
    }
    cells.sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z));
    const keyDir = new THREE.Vector3().subVectors(this.key.target.position, this.key.position).normalize();
    this.kites.forEach((k, i) => {
      const c = cells[i];
      if (!c || day < 0.02) { k.g.visible = false; k.shadow.visible = false; return; }
      const ph = c.h * 40;
      const x = c.x + 5 * Math.sin(this.t * 0.21 + ph), z = c.z + 4 * Math.cos(this.t * 0.17 + ph * 1.3);
      const gnd = this.groundY(x, z) ?? 0;
      const y = gnd + KITE_HEIGHT_M + 2.5 * Math.sin(this.t * 0.33 + ph) + c.h * 4;
      const near = 1 - smooth(52, 70, Math.hypot(x - focus.x, z - focus.z));
      const sc = near * day;
      k.g.visible = sc > 0.01; k.g.position.set(x, y, z);
      k.g.scale.setScalar(Math.max(0.001, sc) * 2.1);
      k.g.rotation.set(0, Math.atan2(this.camera.position.x - x, this.camera.position.z - z), 0.25 * Math.sin(this.t * 0.9 + ph));
      // a dangling tail: the bows swing a little
      k.g.children.forEach((m, n) => { if (n > 0) m.rotation.z = 0.25 * Math.sin(this.t * 1.7 + n * 0.8 + ph); });
      const t = (y - gnd) / Math.max(0.2, -keyDir.y);
      k.shadow.visible = k.g.visible; k.shadow.position.set(x + keyDir.x * t, gnd + 0.05, z + keyDir.z * t);
      k.shadow.scale.setScalar(2.4 * sc); (k.shadow.material as THREE.MeshBasicMaterial).opacity = 0.22 * day * near;
    });
  }
}
