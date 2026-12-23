/**
 * Haptics: a short pulse in the hand for a crash, for a landing (a vehicle or the walker coming down after a jump, a drop or
 * a ramp), for getting in and out of a ride, and for a fare paid or a delivery made.
 * A gamepad gets a dual rumble through its `vibrationActuator`; a phone gets `navigator.vibrate`. A browser with neither
 * gets nothing, and nothing throws. Reduced motion and the switch in the pause menu turn every pulse off.
 *
 * Three parts, the first two with no browser in them: `planPulse` (event in, pulse out) with `PulsePlanner` (the rate limit),
 * `HapticSense` (the game's state each frame to events), and `Haptics` (the pulse to the device).
 */

/** What the player can feel. `impact`: the speed the crash took away, or the speed down just before the ground, m/s. */
export type HapticEvent = { kind: 'crash'; impact: number } | { kind: 'land'; impact: number } | { kind: 'door' } | { kind: 'reward' };

/** One pulse: its length and the two motors of a pad (0..1; `strong` is the low, heavy motor, `weak` the high, light one). */
export interface Pulse { durationMs: number; strong: number; weak: number }

/** No pulse starts within this time of the last pulse, ms: a burst of events is one pulse, not a buzz. */
export const PULSE_GAP_MS = 80;
/** Getting in or out of a ride: a short, light tick. */
export const DOOR_PULSE: Pulse = { durationMs: 30, strong: 0, weak: 0.35 };
/** A fare paid or a delivery made: a longer, soft pulse. */
export const REWARD_PULSE: Pulse = { durationMs: 70, strong: 0.2, weak: 0.6 };
/** The impact that gives a crash full strength, m/s (about 50 km/h into a wall). */
export const CRASH_FULL_MS = 14;
/** The least strength of a crash: every crash is felt. */
const CRASH_MIN_STRENGTH = 0.25;

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** The pulse of a crash: stronger and longer with the impact, up to 200 ms at full strength. */
export function crashPulse(impact: number): Pulse {
  const s = Math.max(CRASH_MIN_STRENGTH, Math.min(1, impact / CRASH_FULL_MS));
  return { durationMs: Math.round(60 + 140 * s), strong: round2(s), weak: round2(Math.min(1, 0.4 + 0.6 * s)) };
}

/** The speed down at the ground (m/s) under which a landing is not felt: a kerb, a step, a hop on the spot (about 0.8 m of fall). */
export const LAND_MIN_MS = 4;
/** The speed down at the ground that gives a landing full strength, m/s (a fall of about 7 m). */
export const LAND_FULL_MS = 12;
/** The least strength of a landing that is felt. */
const LAND_MIN_STRENGTH = 0.2;

/** The pulse of a landing: a thud on the heavy motor, stronger and longer with the speed down, up to 160 ms. */
export function landPulse(impact: number): Pulse {
  const s = Math.max(LAND_MIN_STRENGTH, Math.min(1, (impact - LAND_MIN_MS) / (LAND_FULL_MS - LAND_MIN_MS)));
  return { durationMs: Math.round(50 + 110 * s), strong: round2(s), weak: round2(0.15 + 0.45 * s) };
}

/** Event in, pulse out. */
export function planPulse(e: HapticEvent): Pulse {
  switch (e.kind) {
    case 'crash': return crashPulse(e.impact);
    case 'land': return landPulse(e.impact);
    case 'door': return DOOR_PULSE;
    case 'reward': return REWARD_PULSE;
  }
}

/** `planPulse` with the rate limit: an event within `PULSE_GAP_MS` of the last pulse gives no pulse. */
export class PulsePlanner {
  private last = -Infinity;
  plan(e: HapticEvent, nowMs: number): Pulse | undefined {
    if (nowMs - this.last < PULSE_GAP_MS) return undefined;
    this.last = nowMs;
    return planPulse(e);
  }
}

/** The least speed a crash takes away in one frame, m/s: below it, a knock is not a crash. */
export const CRASH_MIN_DROP_MS = 3;
/** The least loss of speed per second that is a crash, m/s². The vehicles brake at well under half of it. */
export const CRASH_DECEL = 20;
/** After a crash, the time no other crash is felt, s: the bounce off the wall is part of the same crash. */
export const CRASH_HOLD_S = 0.5;
/** The frame lengths a crash is measured over, s: the physics runs at most 15 steps of 1/60 s in one frame. */
const MIN_DT = 1 / 60, MAX_DT = 0.25;
/**
 * The least gain of upward speed per second that is the ground stopping a fall, m/s². A fall only loses upward speed (at g);
 * a road that levels out at the foot of a hill turns the speed down round at well under it; the springs of a vehicle take a
 * fall at several times it.
 */
export const LAND_DECEL = 20;
/** A speed down under this (m/s) is no fall: the body stands, or rolls down a gentle slope. */
const LAND_REST_MS = 1;
/** After a landing, the time no other landing is felt, s: the springs bounce the body up and down again. */
export const LAND_HOLD_S = 0.5;

/** The game's state that haptics reads, once a frame. */
export interface HapticMoment {
  /** 'explore' (the map camera), 'walk', or a ride: 'drive', 'sail', 'fly'. */
  mode: string;
  /** The driven vehicle's signed forward speed, m/s; undefined on foot. */
  speed?: number | undefined;
  /** Which vehicle is driven (any value that is the same object for the same vehicle). */
  ride?: unknown;
  /** Fares paid, deliveries made and rides done in the running activity. */
  paid?: number | undefined;
  /** The vertical speed of the walker or of the driven vehicle, m/s, up positive; undefined where there is none. */
  vy?: number | undefined;
}

const isRide = (mode: string): boolean => mode === 'drive' || mode === 'sail' || mode === 'fly';

/**
 * The readings at the start that give no event: in its first frames the game puts the player where the link or the save
 * says (in a vehicle, say), which is no door.
 */
export const SETTLE_READS = 10;

/** The game's state, frame by frame, to the events a player feels. */
export class HapticSense {
  /** `settle`: the first readings, which only note the state (`SETTLE_READS` in the game; none in a test of the rules). */
  constructor(private settle = 0) {}
  private mode: string | undefined;
  private speed: number | undefined;
  private ride: unknown;
  private paid: number | undefined;
  private hold = 0;
  /** The last vertical speed read, m/s, and the fastest speed down since the body last stood (the fall), m/s (negative). */
  private vy: number | undefined;
  private fall = 0;
  private landHold = 0;
  /** A landing found in the last read: it is felt in this read unless a crash comes with it (then the crash alone is felt). */
  private landing: HapticEvent | undefined;

  /** `dt`: the length of the frame, s. */
  read(m: HapticMoment, dt: number): HapticEvent[] {
    const out = this.read1(m, dt);
    if (this.settle > 0) { this.settle--; this.landing = undefined; return []; }
    return out;
  }

  private read1(m: HapticMoment, dt: number): HapticEvent[] {
    const out: HapticEvent[] = [];
    if (this.mode !== undefined && isRide(this.mode) !== isRide(m.mode)) out.push({ kind: 'door' });
    this.hold = Math.max(0, this.hold - dt);
    const driving = m.mode === 'drive' && m.speed !== undefined;
    if (driving && this.mode === 'drive' && this.speed !== undefined && this.ride === m.ride) {
      const was = this.speed, now = m.speed!;
      const drop = Math.abs(was - now);
      const step = Math.min(MAX_DT, Math.max(MIN_DT, dt));
      if (Math.abs(now) < Math.abs(was) && drop >= CRASH_MIN_DROP_MS && drop / step >= CRASH_DECEL && this.hold === 0) {
        out.push({ kind: 'crash', impact: drop });
        this.hold = CRASH_HOLD_S;
      }
    }
    this.feelLanding(m, dt, out);
    if (m.paid !== undefined && this.paid !== undefined && m.paid > this.paid) out.push({ kind: 'reward' });
    this.mode = m.mode;
    this.speed = driving ? m.speed : undefined;
    this.ride = driving ? m.ride : undefined;
    this.paid = m.paid;
    return out;
  }

  /**
   * A landing: a fall (a speed down of `LAND_MIN_MS` or more) that the ground stops, a sudden gain of upward speed. Read on
   * foot and in the same vehicle only: a door, a new vehicle or the map camera starts the fall over. It is felt a read late,
   * so that a crash in the same moment (a ramp into a wall) is felt alone; a landing while a crash is felt is part of it.
   */
  private feelLanding(m: HapticMoment, dt: number, out: HapticEvent[]): void {
    const crash = out.some((e) => e.kind === 'crash');
    if (this.landing && !crash && this.hold === 0) out.push(this.landing);
    this.landing = undefined;
    this.landHold = Math.max(0, this.landHold - dt);
    const vy = m.vy;
    const same = this.mode === m.mode && (m.mode === 'walk' || (m.mode === 'drive' && this.ride === m.ride));
    if (vy === undefined || !Number.isFinite(vy) || !same || this.vy === undefined) {
      this.vy = vy !== undefined && Number.isFinite(vy) && (m.mode === 'walk' || m.mode === 'drive') ? vy : undefined;
      this.fall = 0;
      return;
    }
    const was = this.vy;
    this.vy = vy;
    this.fall = Math.min(this.fall, vy);
    const step = Math.min(MAX_DT, Math.max(MIN_DT, dt));
    if (vy > was && (vy - was) / step >= LAND_DECEL && this.fall <= -LAND_MIN_MS) {
      if (this.landHold === 0 && !crash && this.hold === 0) this.landing = { kind: 'land', impact: -this.fall };
      this.landHold = LAND_HOLD_S;
      this.fall = 0;
    }
    if (vy > -LAND_REST_MS) this.fall = 0;
  }
}

/** The part of a `Gamepad` haptics uses. */
export interface GamepadLike {
  readonly vibrationActuator?: {
    playEffect?(type: 'dual-rumble', params: { startDelay: number; duration: number; strongMagnitude: number; weakMagnitude: number }): unknown;
  } | null;
}

export interface HapticsOptions {
  /** The connected pad, if any. */
  pad: () => GamepadLike | undefined;
  /** `navigator`, or the part of it with `vibrate`. */
  nav: { vibrate?: (pattern: number) => boolean };
  /** The device is a phone or a tablet (a coarse pointer): only there does `navigator.vibrate` move anything. */
  phone: () => boolean;
  /** No pulses: reduced motion, or the switch in the pause menu. */
  off: () => boolean;
}

/** The pulses to the devices. */
export class Haptics {
  private readonly planner = new PulsePlanner();
  constructor(private readonly o: HapticsOptions) {}

  /** Feel `e` at `nowMs`. True when a pulse was planned (and sent to the device there is, if any). */
  fire(e: HapticEvent, nowMs: number): boolean {
    if (this.o.off()) return false;
    const p = this.planner.plan(e, nowMs);
    if (!p) return false;
    const act = this.o.pad()?.vibrationActuator;
    if (act && typeof act.playEffect === 'function') {
      try {
        const done = act.playEffect('dual-rumble', { startDelay: 0, duration: p.durationMs, strongMagnitude: p.strong, weakMagnitude: p.weak });
        // a pad that cannot rumble rejects: that is no error of the game's
        if (done && typeof (done as Promise<unknown>).catch === 'function') (done as Promise<unknown>).catch(() => {});
      } catch { /* the pad refused */ }
      return true;
    }
    if (this.o.phone() && typeof this.o.nav.vibrate === 'function') {
      try { this.o.nav.vibrate(p.durationMs); } catch { /* the browser refused */ }
    }
    return true;
  }
}

/** The storage key of the switch in the pause menu: 'off' turns the pulses off. */
export const HAPTICS_KEY = 'ktm.haptics';
