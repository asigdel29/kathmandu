/**
 * Rare life sounds near shrines: a temple bell struck now and then, and pigeons taking off from a temple roof. Pure and
 * seeded (the same run gives the same bells), driven by the simulation clock so a capture on the fixed clock hears what
 * the live game hears. Nothing here repeats on a rhythm: each event waits a random 40-90 s after the last.
 */
import { mulberry32, SA_MIDI } from './bhupali.ts';
import { distanceGain } from './paperSfx.ts';

/** A bell is heard from this far (metres); pigeons only from a temple the hero is next to. */
export const BELL_RANGE_M = 80;
export const WINGS_RANGE_M = 30;
/** Half-gain distance of a bell. */
export const BELL_FALLOFF_M = 45;
export const WINGS_FALLOFF_M = 22;
/** The shortest time between two bells, and between two flocks (seconds). */
export const BELL_MIN_GAP_S = 40;
export const WINGS_MIN_GAP_S = 35;

export type LifeEvent =
  | { kind: 'bell'; midi: number; vel: number; distance: number }
  | { kind: 'wings'; seed: number; gain: number; distance: number };

export class LifeTimer {
  private rng: () => number;
  private bellIn: number;
  private wingsIn: number;
  private flocks = 0;
  constructor(readonly seed = 29) {
    this.rng = mulberry32(seed);
    this.bellIn = 25 + this.rng() * 30;
    this.wingsIn = 18 + this.rng() * 30;
  }

  /**
   * Advance `dt` seconds. `templeM`: distance to the nearest temple (undefined: none loaded). `night` 0..1.
   * A timer that runs out while the hero is away waits and strikes soon after he arrives, never before it is due.
   */
  tick(dt: number, templeM: number | undefined, night: number): LifeEvent[] {
    const out: LifeEvent[] = [];
    this.bellIn -= dt; this.wingsIn -= dt;
    if (this.bellIn <= 0) {
      if (templeM !== undefined && templeM <= BELL_RANGE_M) {
        const vel = 0.1 * (1 - 0.3 * night) * distanceGain(templeM, BELL_FALLOFF_M);
        // Sa or Pa of the piece, so the bell is part of its key
        const midi = SA_MIDI + 12 + (this.rng() < 0.7 ? 0 : 7);
        if (vel > 0.012) out.push({ kind: 'bell', midi, vel, distance: templeM });
        this.bellIn = BELL_MIN_GAP_S + this.rng() * 50;
      } else this.bellIn = 4 + this.rng() * 4;
    }
    if (this.wingsIn <= 0) {
      // pigeons roost at night, and only rise from a roof the hero is beside
      if (templeM !== undefined && templeM <= WINGS_RANGE_M && night < 0.6) {
        out.push({ kind: 'wings', seed: 1 + this.flocks++ * 7919 + Math.floor(this.rng() * 1000), gain: distanceGain(templeM, WINGS_FALLOFF_M), distance: templeM });
        this.wingsIn = WINGS_MIN_GAP_S + this.rng() * 55;
      } else this.wingsIn = 4 + this.rng() * 4;
    }
    return out;
  }
}
