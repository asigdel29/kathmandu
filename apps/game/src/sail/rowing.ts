/**
 * The rowing stroke as a small integrator. A stroke is one cycle of `phase` (0..1): the drive (the blade in the water,
 * the first `drive` of the cycle) pushes the boat with a thrust that swells and fades (sin squared), the recovery
 * (the blade lifted and carried forward) pushes nothing, and water drag (linear plus quadratic) slows the boat all the
 * while. So the boat surges with every stroke and eases between them. A pedal boat is the same integrator with a
 * drive that fills the whole cycle (two thrust pulses a turn would be the cranks; one smooth pulse per turn is
 * enough here) and a quicker cadence, so its surge is small.
 *
 * Pure maths, stepped on a fixed substep: the same inputs always give the same distance, speed and phase.
 */
export interface RowParams {
  /** Seconds per stroke. */
  periodS: number;
  /** Fraction of the stroke the blade is in the water (1 = continuous: a pedal boat). */
  drive: number;
  /** Peak thrust at mid-drive, m/s^2. */
  thrust: number;
  /** Linear and quadratic water drag, 1/s and 1/m. */
  drag: number;
  dragQuad: number;
  /** Thrust of backing water (S held), m/s^2, applied in reverse. */
  backThrust: number;
  /** Fastest the boat may go astern, m/s. */
  maxAstern: number;
}

export const DUNGA_ROW: RowParams = { periodS: 1.9, drive: 0.42, thrust: 5, drag: 0.32, dragQuad: 0.16, backThrust: 1.1, maxAstern: 0.8 };
export const PEDAL_ROW: RowParams = { periodS: 1.1, drive: 1, thrust: 2.5, drag: 0.32, dragQuad: 0.16, backThrust: 1.1, maxAstern: 0.8 };

const SUBSTEP_S = 1 / 120;

/** Thrust at a point of the stroke, m/s^2: zero in the recovery, a sin-squared pulse through the drive. */
export function strokeThrust(phase: number, p: RowParams): number {
  const u = phase / p.drive;
  return u >= 0 && u < 1 ? p.thrust * Math.sin(Math.PI * u) ** 2 : 0;
}

/** Mean thrust over a whole stroke, m/s^2 (the integral of sin squared over the drive is half its length). */
export function meanThrust(p: RowParams): number { return (p.thrust * p.drive) / 2; }

/** The speed the boat settles at when it rows without pause: mean thrust against drag, solved as a quadratic, m/s. */
export function terminalSpeed(p: RowParams): number {
  const a = p.dragQuad, b = p.drag, c = -meanThrust(p);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** Blade angle about the oarlock, radians: +0.6 reaching forward at the catch, -0.6 aft at the finish; the recovery swings it back. */
export function oarSweep(phase: number, p: RowParams): number {
  if (p.drive >= 1) return 0;
  if (phase < p.drive) { const u = phase / p.drive; return 0.6 - 1.2 * (1 - Math.cos(Math.PI * u)) / 2; }
  const r = (phase - p.drive) / (1 - p.drive);
  return -0.6 + 1.2 * (1 - Math.cos(Math.PI * r)) / 2;
}

/** How far the blade is lifted out of the water, radians (0 through the drive, a lift and fall through the recovery). */
export function oarLift(phase: number, p: RowParams): number {
  if (p.drive >= 1 || phase < p.drive) return 0;
  const r = (phase - p.drive) / (1 - p.drive);
  return 0.45 * Math.sin(Math.PI * r);
}

export interface RowInput {
  /** Rowing forward (W held): strokes follow one another. */
  row: boolean;
  /** Backing water (S held). */
  back: boolean;
}

export class Rower {
  /** 0..1 through the current stroke. */
  phase = 0;
  /** Signed speed along the boat's heading, m/s. */
  speed = 0;
  /** Strokes started so far. */
  strokes = 0;
  /** True for the step on which a new stroke began (the blades catch): the sound cue. */
  caught = false;
  private carry = 0;

  constructor(readonly params: RowParams) {}

  /** Advance by dt seconds; returns the distance covered along the heading, m (negative astern). */
  step(dt: number, input: RowInput): number {
    const p = this.params;
    this.caught = false;
    let moved = 0;
    this.carry += dt;
    while (this.carry >= SUBSTEP_S - 1e-12) {
      this.carry -= SUBSTEP_S;
      const engaged = input.row || this.phase > 0;
      let a = 0;
      if (engaged) {
        a += strokeThrust(this.phase, p);
        const before = this.phase;
        this.phase += SUBSTEP_S / p.periodS;
        if (this.phase >= 1) {
          this.phase -= 1;
          if (input.row) { this.strokes++; this.caught = true; } else this.phase = 0; // let go: the last stroke finishes, then rest
        } else if (before === 0 && input.row) { this.strokes++; this.caught = true; }
      }
      if (input.back && !input.row && this.speed > -p.maxAstern) a -= p.backThrust;
      const v = this.speed;
      a -= p.drag * v + p.dragQuad * v * Math.abs(v);
      this.speed = v + a * SUBSTEP_S;
      if (!input.back && this.speed < 0 && !input.row) this.speed = Math.min(0, this.speed) * 0.98; // stern way dies away
      moved += this.speed * SUBSTEP_S;
    }
    return moved;
  }
}
