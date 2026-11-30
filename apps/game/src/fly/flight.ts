/**
 * Flight, as small pure simulations: the paraglider (a glide with a polar, banked turns, thermal and ridge lift, a
 * landing on any flat) and the pigeon (flap to climb, glide to sink, perch on a roof or a temple tier, scatter
 * a flock when it comes in low). Heading as everywhere: forward = (sin yaw, cos yaw), a positive turn is to the left.
 * Heights are metres in the game's frame (terrain height over the valley floor, as `groundY` returns it).
 */
import { ridgeLift, thermalLiftAt, type Thermal, type XZ } from './thermals.ts';

/** What the air and the ground give a flyer. */
export interface Sky {
  groundY(x: number, z: number): number;
  /** Terrain gradient at a point: rise per metre east (x) and south (z). */
  gradient(x: number, z: number): XZ;
  thermals: readonly Thermal[];
  /** Unit direction the wind blows toward, its speed (m/s), and the unit horizontal direction of the sun. */
  wind: XZ; windSpeed: number; sunward: XZ;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (v: number, to: number, rate: number, dt: number) => v + Math.max(-rate * dt, Math.min(rate * dt, to - v));

/* ------------------------------------------------------------------------------------------------ paraglider */

export const GLIDER = { trim: 8.5, fast: 11.5, slow: 6.5, sinkTrim: 1.05, maxBank: 0.55, yawRate: 0.95, launchSpeed: 6 } as const;

export interface GliderInput {
  /** -1..1; positive turns left. */
  turn: number;
  /** Speed bar pushed: faster and sinking faster. */
  fast: boolean;
  /** Brakes: slower, a little less sink at first, a stall when held too long. */
  brake: boolean;
}

/** Sink rate of the paraglider at an airspeed, m/s: least at trim speed, more both faster and slower (the polar). */
export function glideSink(speed: number): number {
  return GLIDER.sinkTrim + 0.04 * (speed - GLIDER.trim) ** 2;
}

export class GliderSim {
  x: number; z: number; y: number; yaw: number;
  /** Airspeed, m/s. */
  speed: number = GLIDER.launchSpeed;
  bank = 0;
  /** Vertical speed this step (air motion minus sink), m/s. */
  vy = 0;
  /** Air motion this step (thermal plus ridge), m/s. */
  air = 0;
  landed = false;
  /** True when the landing was on ground too steep to stand on: the pilot is dragged down it. */
  rough = false;
  time = 0;
  /** Ground covered, m (for the glide ratio). */
  distance = 0;

  constructor(x: number, z: number, y: number, yaw: number) { this.x = x; this.z = z; this.y = y; this.yaw = yaw; }

  step(dt: number, input: GliderInput, sky: Sky): void {
    if (this.landed) return;
    this.time += dt;
    const target = input.fast ? GLIDER.fast : input.brake ? GLIDER.slow : GLIDER.trim;
    this.speed = approach(this.speed, target, 2.2, dt);
    this.bank = approach(this.bank, input.turn * GLIDER.maxBank, 1.2, dt);
    this.yaw = wrap(this.yaw + GLIDER.yawRate * (this.bank / GLIDER.maxBank) * dt * (GLIDER.trim / Math.max(this.speed, 4)) * 0.7);
    const ground = sky.groundY(this.x, this.z);
    const agl = this.y - ground;
    const thermal = thermalLiftAt(sky.thermals, this.x, this.z, agl);
    const ridge = ridgeLift(sky.gradient(this.x, this.z), agl, sky.wind, sky.windSpeed, sky.sunward);
    this.air = thermal + ridge;
    const sink = glideSink(this.speed) + 0.6 * this.bank * this.bank; // a banked turn costs height
    this.vy = this.air - sink;
    const hx = Math.sin(this.yaw) * this.speed + sky.wind.x * sky.windSpeed * 0.5;
    const hz = Math.cos(this.yaw) * this.speed + sky.wind.z * sky.windSpeed * 0.5;
    this.x += hx * dt; this.z += hz * dt; this.y += this.vy * dt;
    this.distance += Math.hypot(hx, hz) * dt;
    const g = sky.groundY(this.x, this.z);
    if (this.y <= g + 0.2) {
      this.y = g + 0.2;
      const s = sky.gradient(this.x, this.z);
      this.rough = Math.hypot(s.x, s.z) > 0.35;
      this.landed = true; this.speed = 0; this.vy = 0;
    }
  }

  /** Metres of ground covered per metre of height lost so far (infinity before any is lost). */
  glideRatio(startY: number): number { return this.y < startY ? this.distance / (startY - this.y) : Infinity; }
}

/* ------------------------------------------------------------------------------------------------ perches */

export interface Perch { x: number; y: number; z: number; kind: 'tier' | 'roof'; /** Landing reach, m. */ r: number }

/** The places a pigeon can sit: tiers of temple roofs and the tops of buildings. */
export class PerchField {
  private cells = new Map<string, Perch[]>();
  private owned = new Map<string, Perch[]>();
  static readonly CELL = 24;
  private key(x: number, z: number): string { return `${Math.floor(x / PerchField.CELL)},${Math.floor(z / PerchField.CELL)}`; }

  /** Replace the perches of a source (a tile, a landmark). */
  set(id: string, list: readonly Perch[]): void {
    this.remove(id);
    this.owned.set(id, [...list]);
    for (const p of list) { const k = this.key(p.x, p.z); const c = this.cells.get(k); if (c) c.push(p); else this.cells.set(k, [p]); }
  }

  remove(id: string): void {
    const list = this.owned.get(id);
    if (!list) return;
    for (const p of list) {
      const k = this.key(p.x, p.z), c = this.cells.get(k);
      if (!c) continue;
      const rest = c.filter((q) => q !== p);
      if (rest.length) this.cells.set(k, rest); else this.cells.delete(k);
    }
    this.owned.delete(id);
  }

  get count(): number { let n = 0; for (const l of this.owned.values()) n += l.length; return n; }

  /** Perches within `reach` m horizontally of a point (and within `dy` of its height when given), nearest first. */
  near(x: number, z: number, reach: number, y?: number, dy = Infinity): Perch[] {
    const out: { p: Perch; d: number }[] = [];
    const c = PerchField.CELL, r = Math.ceil(reach / c), ci = Math.floor(x / c), cj = Math.floor(z / c);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      for (const p of this.cells.get(`${i},${j}`) ?? []) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d <= reach && (y === undefined || Math.abs(p.y - y) <= dy)) out.push({ p, d });
      }
    }
    return out.sort((a, b) => a.d - b.d).map((o) => o.p);
  }
}

/* ------------------------------------------------------------------------------------------------ pigeon */

export const PIGEON = { cruise: 9, slow: 2.5, glide: 6.5, climb: 2.4, flapClimb: 4.2, sink: 1.0, yawRate: 1.8, flapHz: 3.6, perchReach: 1.6, perchBand: 1.4, minAgl: 0.5, hop: 3 } as const;

export interface PigeonInput {
  /** W: flap on, level flight. */
  flap: boolean;
  /** Space: strong flaps, a climb. */
  climb: boolean;
  /** S: wings back, braking and sinking: how a pigeon comes in to land. */
  brake: boolean;
  /** -1..1; positive turns left. */
  turn: number;
}

export class PigeonSim {
  x: number; z: number; y: number; yaw: number;
  speed = 0;
  vy = 0;
  /** 0..1 through a flap; held near the top while gliding. */
  flapPhase = 0;
  flapping = false;
  perch: Perch | null = null;
  /** Set for one step when the pigeon has just settled on a perch or left it. */
  justPerched = false; justLeft = false;

  constructor(x: number, z: number, y: number, yaw: number, perch: Perch | null = null) {
    this.x = x; this.z = z; this.y = y; this.yaw = yaw; this.perch = perch;
    if (perch) { this.x = perch.x; this.y = perch.y; this.z = perch.z; }
  }

  step(dt: number, input: PigeonInput, sky: Pick<Sky, 'groundY'>, perches?: PerchField): void {
    this.justPerched = false; this.justLeft = false;
    const wantsOff = input.flap || input.climb;
    if (this.perch) {
      this.flapping = false;
      this.yaw = wrap(this.yaw + input.turn * 1.2 * dt); // shuffles round on the perch
      if (!wantsOff) return;
      // take off: a hop up and forward
      this.perch = null; this.justLeft = true; this.speed = PIGEON.hop; this.vy = PIGEON.flapClimb;
    }
    this.flapping = wantsOff;
    const targetSpeed = input.brake ? PIGEON.slow : wantsOff ? PIGEON.cruise : PIGEON.glide;
    this.speed = approach(this.speed, targetSpeed, input.brake ? 6 : 3, dt);
    const targetVy = input.climb ? PIGEON.flapClimb : input.flap ? 0.3 : input.brake ? -PIGEON.sink * 1.6 : -PIGEON.sink * (this.speed / PIGEON.glide);
    this.vy = approach(this.vy, targetVy, 6, dt);
    this.yaw = wrap(this.yaw + input.turn * PIGEON.yawRate * dt);
    this.x += Math.sin(this.yaw) * this.speed * dt;
    this.z += Math.cos(this.yaw) * this.speed * dt;
    this.y += this.vy * dt;
    const floor = sky.groundY(this.x, this.z) + PIGEON.minAgl;
    if (this.y < floor) { this.y = floor; if (this.vy < 0) this.vy = 0; }
    this.flapPhase = this.flapping ? (this.flapPhase + dt * PIGEON.flapHz * (input.climb ? 1.3 : 1)) % 1 : approach(this.flapPhase, 0.18, 2, dt);
    if (perches && (input.brake || !wantsOff) && this.speed < 5) {
      const p = perches.near(this.x, this.z, PIGEON.perchReach, this.y, PIGEON.perchBand)[0];
      if (p && this.vy <= 0.2) { this.perch = p; this.x = p.x; this.y = p.y; this.z = p.z; this.speed = 0; this.vy = 0; this.flapping = false; this.justPerched = true; }
    }
  }
}

/** Wing angle about the shoulder hinge, radians: up at the top of the beat, down at the bottom; lowered a little when perched (a folded wing would show edge-on to the camera behind the bird), held a little raised in a glide. */
export function wingAngle(phase: number, flapping: boolean, perched: boolean): number {
  if (perched) return -0.3;
  if (!flapping) return 0.22;
  return 0.75 * Math.sin(phase * Math.PI * 2) + 0.05;
}

/* ------------------------------------------------------------------------------------------------ flock */

export interface FlockBird {
  /** Where it sits when perched, and its state. */
  perch: Perch;
  state: 'perched' | 'scattered' | 'returning';
  x: number; y: number; z: number; yaw: number;
  t: number;
  /** Seeded phase for its wingbeat and its circling direction. */
  seed: number;
}

/** Distance, m, at which a pigeon on a perch takes fright at the player. */
export const SCATTER_M = 7;
const SCATTER_S = 5;

/**
 * The other pigeons: they sit on perches, burst away when the player comes within SCATTER_M, wheel round for a few
 * seconds, then glide back to a perch of their own and settle. Deterministic from the seed.
 */
export class Flock {
  readonly birds: FlockBird[] = [];
  /** Birds that burst away in the last `update` (for the sound cue). */
  scatteredNow = 0;

  constructor(perches: readonly Perch[], seed = 1, max = 24) {
    const rnd = (i: number) => { let h = Math.imul(seed ^ (i * 2654435761), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    perches.slice(0, max).forEach((p, i) => this.birds.push({ perch: p, state: 'perched', x: p.x, y: p.y, z: p.z, yaw: rnd(i) * Math.PI * 2, t: 0, seed: rnd(i + 99) }));
  }

  update(dt: number, player: { x: number; y: number; z: number }): void {
    this.scatteredNow = 0;
    for (const b of this.birds) {
      if (b.state === 'perched') {
        if (Math.hypot(b.x - player.x, b.z - player.z) < SCATTER_M && Math.abs(b.y - player.y) < 12) {
          b.state = 'scattered'; b.t = 0; this.scatteredNow++;
          b.yaw = Math.atan2(b.x - player.x, b.z - player.z) + (b.seed - 0.5) * 0.8; // away from the player
        }
        continue;
      }
      b.t += dt;
      if (b.state === 'scattered') {
        const circle = b.seed < 0.5 ? 1 : -1;
        b.yaw += circle * 0.7 * dt;
        b.x += Math.sin(b.yaw) * 8 * dt; b.z += Math.cos(b.yaw) * 8 * dt;
        b.y += (b.t < 1.5 ? 3.2 : 0.4) * dt;
        if (b.t > SCATTER_S + b.seed * 3) { b.state = 'returning'; b.t = 0; }
      } else {
        const dx = b.perch.x - b.x, dz = b.perch.z - b.z, dy = b.perch.y - b.y, d = Math.hypot(dx, dz);
        const speed = 7;
        b.yaw = wrap(Math.atan2(dx, dz));
        if (d < speed * dt * 1.2 && Math.abs(dy) < 1.2) { b.x = b.perch.x; b.y = b.perch.y; b.z = b.perch.z; b.state = 'perched'; continue; }
        const step = Math.min(d, speed * dt);
        b.x += (dx / Math.max(d, 1e-6)) * step; b.z += (dz / Math.max(d, 1e-6)) * step;
        b.y += Math.sign(dy) * Math.min(Math.abs(dy), Math.max(1.5, Math.abs(dy) / Math.max(d / speed, 0.4)) * dt);
      }
    }
  }

  get perchedCount(): number { return this.birds.filter((b) => b.state === 'perched').length; }
}
