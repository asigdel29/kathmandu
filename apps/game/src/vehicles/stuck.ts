/** Notices a driven vehicle that cannot get on: on its side, or held where it is although a pedal is down. */

/** It has moved when it is this far from where the wait began, m. */
const MOVED_M = 1;
/** How long it lies on its side before it is helped, s: a roll has time to end. */
const SIDE_S = 2;
/** How long it stays put under a pedal before it is helped, s. */
const HELD_S = 3;

/** How long the driven vehicle has stayed in one place while it should be moving. */
export class StuckWatch {
  /** Where the wait began. */
  private from = { x: Infinity, z: Infinity };
  /** The wait so far, s. */
  private waited = 0;

  /** One step of the driven vehicle: true once, when it is time to stand it somewhere else. */
  step(dt: number, p: { x: number; z: number }, upY: number, throttle: number): boolean {
    const onSide = upY < 0.5;
    if ((!onSide && throttle === 0) || Math.hypot(p.x - this.from.x, p.z - this.from.z) > MOVED_M) {
      this.from = { x: p.x, z: p.z };
      this.waited = 0;
      return false;
    }
    this.waited += dt;
    if (this.waited < (onSide ? SIDE_S : HELD_S)) return false;
    this.waited = 0;
    return true;
  }
}
