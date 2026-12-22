/**
 * A crash of the driven vehicle, as plain functions with no physics in them: the loss of horizontal speed between two
 * physics steps gives a strength from 0 to 1, and one impact event goes to whoever listens (the sound, the camera shake,
 * the haptics). Normal brakes lose a fraction of a metre a second in a step, so they never count.
 */

/** A loss of speed in one physics step at or under this (m/s) is no impact. */
export const IMPACT_MIN_LOSS_MS = 2;
/** A loss of speed in one physics step of this (m/s) or more is an impact of strength 1. */
export const IMPACT_FULL_LOSS_MS = 15;
/** After an impact, the body bounces and settles: no second impact is heard for this long (s). */
export const IMPACT_SETTLE_S = 0.4;

/** The strength (0 to 1) of a loss of speed in one physics step, m/s. */
export function impactStrength(lossMs: number): number {
  if (!(lossMs > IMPACT_MIN_LOSS_MS)) return 0;
  return Math.min(1, (lossMs - IMPACT_MIN_LOSS_MS) / (IMPACT_FULL_LOSS_MS - IMPACT_MIN_LOSS_MS));
}

/** Reads the driven vehicle's velocity once a physics step and finds the steps in which it hit something. */
export class ImpactDetector {
  private speed: number | undefined;
  private settle = 0;

  /** The horizontal velocity after this step (m/s) and the step (s); the strength of an impact in it, 0 for none. */
  sample(vx: number, vz: number, dt: number): number {
    const speed = Math.hypot(vx, vz);
    const before = this.speed;
    this.speed = Number.isFinite(speed) ? speed : undefined;
    if (this.settle > 0) { this.settle -= dt; return 0; }
    if (before === undefined || this.speed === undefined) return 0;
    const s = impactStrength(before - this.speed);
    if (s > 0) this.settle = IMPACT_SETTLE_S;
    return s;
  }

  /** Forget the last speed: the next sample starts over (a new vehicle, a teleport, a restart). */
  reset(): void { this.speed = undefined; this.settle = 0; }
}

/** One impact: its strength (0 to 1), where it happened and the simulation clock. */
export interface Impact { strength: number; x: number; z: number; t: number }
export type ImpactListener = (e: Impact) => void;

/** The impact event: the game emits it once for each crash; the sound, the camera shake and the haptics listen. */
export class ImpactBus {
  private readonly listeners = new Set<ImpactListener>();
  /** Impacts emitted so far. */
  count = 0;
  last: Impact | undefined;

  /** Listen; the returned function stops listening. */
  on(fn: ImpactListener): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit(e: Impact): void {
    this.count++;
    this.last = e;
    for (const fn of this.listeners) fn(e);
  }
}
/** The driver's mass as the springs feel it, kg. */
const DRIVER_KG = 75;
/**
 * The vertical speed (m/s, up positive) that the body gets as the driver gets in (down) or out (up, half as much): his mass
 * over the vehicle's, made a little larger so a car's dip shows, and held in small limits so a motorbike does not jump.
 */
export function doorDipMs(kind: 'enter' | 'exit', massKg: number): number {
  const v = Math.min(0.45, Math.max(0.05, (4 * DRIVER_KG) / Math.max(1, massKg)));
  return kind === 'enter' ? -v : Math.max(0.05, v / 2);
}
