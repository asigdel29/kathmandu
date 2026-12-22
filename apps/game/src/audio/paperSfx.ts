/**
 * The paper sounds of the game, as pure helpers: which flaps speak (one per gesture, never closer than 0.6 s), the
 * footfalls of a walking puppet, the footstep surfaces, the pigeons' wings, the rumble under driving and the pan and
 * distance of a sound in the world. The live engine (`Audio.ts`) and the offline render for capture (`offline.ts`) use
 * the same functions, so the page and the video sound alike.
 */
import { createFlapCollector, finish, grain, hashSeed, Biquad, noiseGen, SURFACES, type FlapEvent } from '../paper/lib/paper-sound.js';
import { mulberry32 } from './bhupali.ts';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- flaps -------------------------------------------------------------------------------------------------------

/** Half-gain distance of a flap, in metres: tiles are 800 m wide, so the ring that rises around the hero is heard, a tile two rings away is not. */
export const FLAP_FALLOFF_M = 420;
/** No flap starts closer than this to the one before it (seconds); the card's floor is 0.5. */
export const FLAP_GAP_S = 0.6;
/** The kit's own player spaces its flaps 0.7 +- 0.1 s: never under 0.6, so it never fights the planner above. */
export const FLAP_SPACING_S = 0.7;
export const FLAP_SPACING_JITTER_S = 0.1;

export interface Gesture { size: number; up: boolean; pan: number; distance: number; key: string; seed: number }
export type SpokenFlap = Gesture & { t: number };

/**
 * Decides which gestures speak: the nearest, largest one per step wins (the kit's collector), a key speaks once per
 * window, and nothing starts within FLAP_GAP_S of the last flap. A refused gesture is silent, never queued; the
 * simulation clock `now` is what time means here, so a capture on the fixed clock decides what the live game does.
 */
export class FlapPlanner {
  private col: ReturnType<typeof createFlapCollector>;
  private last = -Infinity;
  private now = 0;
  private spoke: SpokenFlap | null = null;
  constructor(private speak: (flap: SpokenFlap) => void, private falloff = FLAP_FALLOFF_M) {
    this.col = createFlapCollector({
      flap: (ev: FlapEvent) => {
        if (this.now - this.last < FLAP_GAP_S) return false;
        this.last = this.now;
        this.spoke = { ...(ev as Gesture), t: this.now };
        this.speak(this.spoke);
        return true;
      },
    }, { falloff, groupWindow: 0.5 });
  }

  /** A hinge or tile starts to move. Gestures beyond ~2.4 x the falloff distance are not heard and not kept. */
  add(g: Gesture): void {
    if (g.distance > this.falloff * 2.4) return;
    this.col.add(g);
  }

  /** Once per step, with the simulation clock: voices at most one of the gestures added since the last call. */
  flush(now: number): SpokenFlap | null {
    this.now = now;
    this.spoke = null;
    this.col.flush(now);
    return this.spoke;
  }

  reset(): void { this.col.reset(); this.last = -Infinity; this.now = 0; this.spoke = null; }
}

// ---- the player's actions: enter, exit, a crash ----------------------------------------------------------------

/** The peak level of a knock at strength 1: louder than a flap (0.13), as a crash is rarer and larger. */
export const KNOCK_LEVEL = 0.2;
/** The knock's level for a strength from 0 to 1: a soft tap for a door, the full knock for a hard crash. */
export function knockLevel(strength: number): number { return KNOCK_LEVEL * (0.15 + 0.85 * clamp(Number.isFinite(strength) ? strength : 0, 0, 1)); }
/** The strength of the soft knock that closes a door (enter) or opens it (exit). */
export const DOOR_KNOCK = { enter: 0.2, exit: 0.14 } as const;

/**
 * A card knock: a fist on a box of card. One dull thump through two low band-passes, a little buzz of the card for a hard
 * hit, low-passed under the flap's corner. A harder hit is lower and rings longer. Returns { buf, level } as the kit's sounds do.
 */
export function synthKnock({ strength = 0.5, seed = 1, sr = 48000 }: { strength?: number; seed?: number; sr?: number } = {}): { buf: Float32Array; level: number } {
  const s = clamp(Number.isFinite(strength) ? strength : 0, 0, 1), r = mulberry32(seed);
  const dur = 0.08 + 0.12 * s, n = Math.ceil((dur + 0.01) * sr);
  const noise = noiseGen((r() * 4294967296) | 0);
  const gr = new Float32Array(n), out = new Float32Array(n);
  grain(gr, sr, noise, 0.001, 1, 0.003 + 0.004 * s);
  grain(gr, sr, noise, 0.004 + r() * 0.004, 0.45, 0.002 + 0.002 * s);
  for (let k = 0, m = Math.round(1 + 4 * s); k < m; k++) grain(gr, sr, noise, 0.012 + r() * dur * 0.5, 0.18 * s * (0.6 + 0.8 * r()), 0.0015 + r() * 0.002);
  const body = new Biquad('bp', (210 - 80 * s) * (0.92 + 0.16 * r()), 1.5, sr), box = new Biquad('bp', (480 - 120 * s) * (0.9 + 0.2 * r()), 2.2, sr);
  const lp1 = new Biquad('lp', 1150, 0.6, sr), lp2 = new Biquad('lp', 1150, 0.6, sr), hp = new Biquad('hp', 55, 0.7, sr);
  for (let i = 0; i < n; i++) {
    const x = 1.4 * body.run(gr[i]!) + 0.7 * box.run(gr[i]!) + 0.08 * gr[i]!;
    out[i] = hp.run(lp2.run(lp1.run(x)));
  }
  finish(out, sr, { attack: 0.0015, tailFrom: 0.55, peakWithin: 0.012 });
  return { buf: out, level: knockLevel(s) };
}

/** One sound of the player's actions: a door (enter, exit) or a crash, its strength (0 to 1) and the simulation clock. */
export interface ActionSound { kind: 'enter' | 'exit' | 'impact'; strength: number; t: number; seed: number }

/**
 * The sounds of the player's own actions, through a flap planner of their own (the world's rising tiles do not drown them):
 * at most one in a step, none within FLAP_GAP_S of the last, so a quick second press or the bounces after a crash do not
 * stack. Of a door and a crash in one step the crash speaks (it is the larger gesture).
 */
export class ActionSounds {
  private planner: FlapPlanner;
  private strength = new Map<string, number>();
  private count = 0;
  constructor(speak: (s: ActionSound) => void) {
    this.planner = new FlapPlanner((f) => {
      const kind = f.key as ActionSound['kind'];
      speak({ kind, strength: this.strength.get(kind) ?? 0, t: f.t, seed: f.seed });
    });
  }

  /** E at a vehicle: one flap and a soft knock, if the planner lets it speak. */
  door(kind: 'enter' | 'exit'): void { this.add(kind, DOOR_KNOCK[kind], 0.3); }

  /** A crash of the strength (0 to 1) given: one knock at that level. */
  impact(strength: number): void {
    const s = clamp(Number.isFinite(strength) ? strength : 0, 0, 1);
    this.add('impact', Math.max(s, this.strength.get('impact') ?? 0), 0.5 + 0.5 * s);
  }

  private add(kind: ActionSound['kind'], strength: number, size: number): void {
    this.strength.set(kind, strength);
    this.planner.add({ size, up: kind !== 'exit', pan: 0, distance: 0, key: kind, seed: hashSeed('action', kind, this.count++) });
  }

  /** Once per step, with the simulation clock: voices at most one of the actions since the last call. */
  flush(now: number): void { this.planner.flush(now); this.strength.clear(); }

  reset(): void { this.planner.reset(); this.strength.clear(); this.count = 0; }
}

// ---- footsteps ---------------------------------------------------------------------------------------------------

/**
 * Two surfaces, slightly apart: the printed page (soft, like paper on paper) and the brick core (a touch harder and
 * more hollow, like a card over a box). Both stay as dull as the kit's own (low-pass at or under 2.1 kHz).
 */
SURFACES.page = { ...SURFACES.grass!, bedHz: 1050, lpHz: 1650, gain: 0.85 };
SURFACES.brick = { ...SURFACES.grass!, bedHz: 1250, resHz: [780, 1450], lpHz: 1850, knock: 0.15, gain: 1 };

export type FootSurface = 'page' | 'brick';

/** Brick underfoot in a `*-core` zone and on a built surface (a terrace, a stair, a plinth); the page everywhere else. */
export function footSurface(zone: string | undefined, onBuilt: boolean): FootSurface {
  return onBuilt || zone?.endsWith('-core') ? 'brick' : 'page';
}

/** One footfall per half turn of the puppet's gait phase; reports which foot, never more than two per call. */
export class FootfallTracker {
  private n: number | null = null;
  update(phase: number, walking: boolean): (0 | 1)[] {
    const k = Math.floor(phase / Math.PI);
    if (!walking || this.n === null || k < this.n) { this.n = k; return []; }
    const out: (0 | 1)[] = [];
    for (let i = this.n + 1; i <= k && out.length < 2; i++) out.push((i & 1) as 0 | 1);
    this.n = k;
    return out;
  }
  reset(): void { this.n = null; }
}

// ---- space -------------------------------------------------------------------------------------------------------

/** Stereo pan (-1 left .. 1 right) of a source at (sx, sz) for a listener at (lx, lz) looking along `yaw` (forward = (sin yaw, cos yaw)). */
export function panFor(lx: number, lz: number, yaw: number, sx: number, sz: number): number {
  const dx = sx - lx, dz = sz - lz, d = Math.hypot(dx, dz);
  if (d < 1) return 0;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  // right of forward on the ground plane (x right, z toward the camera: right = (-fz, fx) for a y-up right-handed world)
  const side = (dx * -fz + dz * fx) / d;
  return clamp(side, -1, 1) * clamp(d / 12, 0.2, 1);
}

/** The kit's distance law, 1 near and 0.5 at `falloff`. */
export const distanceGain = (d: number, falloff: number): number => 1 / (1 + (d / falloff) ** 4);

// ---- driving -----------------------------------------------------------------------------------------------------

/** The rumble's loudness 0..1 for a speed in m/s: nothing at rest (under 0.4 m/s), a soft murmur at a walk, most at 22 m/s. */
export function rumbleLevel(speedMs: number): number {
  const s = Number.isFinite(speedMs) ? Math.abs(speedMs) : 0;
  return smooth(0.4, 1.8, s) * (0.2 + 0.8 * clamp(s / 22, 0, 1));
}

/** The low-pass corner of the rumble in Hz: it brightens a little with speed but stays a rumble. */
export function rumbleCutoff(speedMs: number): number {
  const s = Number.isFinite(speedMs) ? Math.abs(speedMs) : 0;
  return 150 + 330 * clamp(s / 25, 0, 1);
}

/** Peak gain of the rumble bed at level 1 (about footstep loudness). */
export const RUMBLE_GAIN = 0.22;

/** One loop of the rumble's source: seeded noise with slow paper-like lumps, the seam cross-faded. */
export function rumbleSource(sr: number, seconds = 3, seed = 4417): Float32Array {
  const n = Math.round(seconds * sr), out = new Float32Array(n + Math.round(0.25 * sr));
  const noise = noiseGen(seed), r = mulberry32(seed);
  let lump = 1, target = 1;
  const every = Math.round(sr / 14);
  for (let i = 0; i < out.length; i++) {
    if (i % every === 0) target = 0.45 + 1.1 * r() ** 2;
    lump += (target - lump) * 0.0025;
    out[i] = noise() * lump;
  }
  const x = Math.round(0.25 * sr), loop = out.slice(0, n);
  for (let i = 0; i < x; i++) { const u = i / x; loop[i] = out[i]! * u + out[n + i]! * (1 - u); }
  return loop;
}

// ---- pigeons' wings ----------------------------------------------------------------------------------------------

/**
 * A few pigeons taking off: a flurry of small card claps that starts fast and slows, over a faint breath of air. The
 * same recipe as the flaps (grains through short band-passes, a low-pass, the kit's finish), a size of a card.
 */
export function synthWings({ seed = 1, sr = 48000 }: { seed?: number; sr?: number } = {}): { buf: Float32Array; level: number } {
  const r = mulberry32(seed);
  const dur = 0.8 + r() * 0.45, n = Math.ceil((dur + 0.012) * sr);
  const noise = noiseGen((r() * 4294967296) | 0);
  const gr = new Float32Array(n), air = new Float32Array(n), out = new Float32Array(n);
  let t = 0.004, gap = 0.04 + r() * 0.015, amp = 1;
  while (t < dur - 0.06) {
    const a = amp * (0.7 + 0.5 * r());
    grain(gr, sr, noise, t, a, 0.0035 + r() * 0.003);
    grain(gr, sr, noise, t + 0.005 + r() * 0.006, a * 0.55, 0.003 + r() * 0.002);
    if (r() < 0.4) grain(gr, sr, noise, t + 0.011 + r() * 0.01, a * 0.3, 0.004);
    t += gap * (0.8 + 0.4 * r());
    gap *= 1.075;
    amp *= 0.93;
  }
  for (let i = 0; i < n; i++) { const e = Math.sin((Math.PI * i) / n); air[i] = noise() * e * e * 0.12; }
  const body = [new Biquad('bp', 620 * (0.9 + 0.2 * r()), 0.9, sr), new Biquad('bp', 1250, 1.4, sr)];
  const bed = new Biquad('bp', 700, 0.5, sr);
  const lp1 = new Biquad('lp', 1450, 0.6, sr), lp2 = new Biquad('lp', 1450, 0.6, sr), hp = new Biquad('hp', 260, 0.7, sr);
  for (let i = 0; i < n; i++) {
    const x = 0.8 * body[0]!.run(gr[i]!) + 0.3 * body[1]!.run(gr[i]!) + 0.3 * gr[i]! + bed.run(air[i]!);
    out[i] = hp.run(lp2.run(lp1.run(x)));
  }
  finish(out, sr, { attack: 0.004, tailFrom: 0.7 });
  return { buf: out, level: WINGS_LEVEL };
}

/** The wings' level: a flap is 0.13, a footstep 0.02; a flock taking off sits between, and is rare. */
export const WINGS_LEVEL = 0.05;

export { hashSeed };
