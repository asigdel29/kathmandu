/**
 * The boat's motion on the water: the rower sets the speed along the heading (sail/rowing.ts), the current carries it
 * along the river, and the banks stop it: every sample point of the hull must stay in water, so the boat slides along a
 * bank it meets at a slant and stops dead against one it meets square. Heading as everywhere: forward = (sin yaw, cos
 * yaw), a positive turn is to the left.
 */
import { DUNGA_ROW, PEDAL_ROW, Rower, type RowParams } from './rowing.ts';
import type { WaterQuery } from './waterField.ts';

export type BoatKind = 'dunga' | 'pedal';

export const BOATS: Record<BoatKind, { label: string; length: number; width: number; row: RowParams; yawRate: number }> = {
  dunga: { label: 'Dunga', length: 4.6, width: 1.3, row: DUNGA_ROW, yawRate: 0.9 },
  pedal: { label: 'Pedal boat', length: 3.2, width: 1.7, row: PEDAL_ROW, yawRate: 1.1 },
};

export interface BoatInput {
  row: boolean;
  back: boolean;
  /** -1..1; positive turns left. */
  turn: number;
}

/** Share of its speed a boat keeps after it grinds against a bank. */
const BUMP_KEEP = 0.3;
/** Share of its speed a boat keeps each step it scrapes along a bank. */
const SLIDE_KEEP = 0.985;
const YAW_EASE = 5;

export class BoatSim {
  x: number; z: number; yaw: number;
  readonly rower: Rower;
  /** The velocity over the water's bed this step (heading plus current), m/s. */
  vx = 0; vz = 0;
  yawRate = 0;
  /** True for a step in which a bank stopped (part of) the move. */
  bumped = false;
  /** The current under the boat this step, m/s. */
  flow = { x: 0, z: 0 };
  readonly length: number; readonly width: number;
  private turnRate: number;

  constructor(readonly kind: BoatKind, private water: WaterQuery, x: number, z: number, yaw: number) {
    const d = BOATS[kind];
    this.x = x; this.z = z; this.yaw = yaw;
    this.length = d.length; this.width = d.width; this.turnRate = d.yawRate;
    this.rower = new Rower(d.row);
  }

  /** Where the hull's sample points lie for a position and heading: bow, stern, both shoulders and both quarters. */
  hull(x: number, z: number, yaw: number): [number, number][] {
    const s = Math.sin(yaw), c = Math.cos(yaw), hl = this.length / 2, hw = this.width / 2;
    const at = (f: number, r: number): [number, number] => [x + s * f - c * r, z + c * f + s * r];
    return [at(hl, 0), at(-hl, 0), at(hl * 0.5, hw), at(hl * 0.5, -hw), at(-hl * 0.5, hw), at(-hl * 0.5, -hw)];
  }

  private fits(x: number, z: number, yaw: number): boolean {
    for (const [px, pz] of this.hull(x, z, yaw)) if (!this.water.contains(px, pz)) return false;
    return true;
  }

  step(dt: number, input: BoatInput): void {
    this.bumped = false;
    const moved = this.rower.step(dt, input);
    // turning needs some way on, and a little oar work even from rest
    const way = Math.min(1, Math.abs(this.rower.speed) / 1.5);
    const target = input.turn * this.turnRate * (0.45 + 0.55 * way);
    this.yawRate += (target - this.yawRate) * Math.min(1, dt * YAW_EASE);
    let yaw = this.yaw + this.yawRate * dt;
    if (!this.fits(this.x, this.z, yaw)) { yaw = this.yaw; this.yawRate = 0; this.bumped = true; }
    this.yaw = yaw;
    this.flow = this.water.flowAt(this.x, this.z);
    const dx = Math.sin(this.yaw) * moved + this.flow.x * dt, dz = Math.cos(this.yaw) * moved + this.flow.z * dt;
    if (this.fits(this.x + dx, this.z + dz, this.yaw)) { this.x += dx; this.z += dz; }
    else {
      this.bumped = true;
      // a slant: slide along the bank, losing a little way to its friction; a square hit: stop dead
      if (this.fits(this.x + dx, this.z, this.yaw)) { this.x += dx; this.rower.speed *= SLIDE_KEEP; }
      else if (this.fits(this.x, this.z + dz, this.yaw)) { this.z += dz; this.rower.speed *= SLIDE_KEEP; }
      else this.rower.speed *= BUMP_KEEP;
    }
    this.vx = Math.sin(this.yaw) * this.rower.speed + this.flow.x;
    this.vz = Math.cos(this.yaw) * this.rower.speed + this.flow.z;
  }

  /** Speed through the water along the heading, m/s. */
  get speed(): number { return this.rower.speed; }
  get level(): number { return this.water.levelAt(this.x, this.z) ?? 0; }
}
