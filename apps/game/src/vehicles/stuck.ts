/** Notices a driven vehicle that cannot get on: on its side, or one that goes neither forward nor back. */

/** It has moved when it is this far from where the wait began, m. */
const MOVED_M = 1;
/** It has also moved when the range of its headings has grown by this much (10 degrees): a leg of a turn in a tight place gains little ground, rad. */
const TURNED_RAD = Math.PI / 18;
/** How long it lies on its side before it is helped, s: a roll has time to end. */
const SIDE_S = 2;
/** How long one pedal is held in one place before that way counts as shut, s. */
const HELD_S = 1.5;
/** The most that the waits grow when help in one place does not free it. */
const MAX_SLOWER = 32;

/** What the driven vehicle has tried since it last moved. */
export class StuckWatch {
  /** Where the vehicle last moved to. */
  private from = { x: Infinity, z: Infinity };
  /**
   * The heading at the last step; how far it has turned in all; the least and the most of that since the vehicle left a place;
   * and the width of that range when it last counted as a move. A swing to and fro does not widen the range, a turn does.
   */
  private heading = { yaw: 0, turned: 0, min: 0, max: 0, counted: 0 };
  /** Where it was last helped, and how much longer each wait there is now. */
  private helped = { x: Infinity, z: Infinity, slower: 1 };
  /** Time on its side, and time with the present pedal, s. */
  private side = 0;
  private held = 0;
  /** The pedal down now: 1 forward, -1 back, 0 none. */
  private pedal = 0;
  /** The ways tried without movement. */
  private shut = new Set<number>();

  /**
   * One step of the driven vehicle: true once, when it is time to stand it somewhere else. An upright vehicle is helped only
   * after Forward and Reverse have both failed, and a way that another vehicle blocks (`blocked`) does not count.
   */
  step(dt: number, p: { x: number; z: number }, yaw: number, upY: number, throttle: number, blocked: () => boolean): boolean {
    const h = this.heading;
    // only an upright vehicle turns: on its nose or roof the heading flips or spins without it getting on
    if (upY >= 0.5) {
      h.turned += Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw));
      h.min = Math.min(h.min, h.turned);
      h.max = Math.max(h.max, h.turned);
    }
    h.yaw = yaw;
    const left = Math.hypot(p.x - this.from.x, p.z - this.from.z) > MOVED_M;
    if (left || h.max - h.min > h.counted + TURNED_RAD) {
      this.from = { x: p.x, z: p.z };
      if (left) h.min = h.max = h.turned;
      h.counted = h.max - h.min;
      this.side = this.held = 0;
      this.shut.clear();
    }
    const slower = this.wasHelped(p) ? this.helped.slower : 1;
    if (upY < 0.5) {
      this.side += dt;
      return this.side >= SIDE_S * slower && this.help(p);
    }
    this.side = 0;
    const pedal = Math.sign(throttle);
    if (pedal !== this.pedal) { this.pedal = pedal; this.held = 0; }
    if (pedal === 0) return false;
    this.held += dt;
    if (this.held < HELD_S * slower) return false;
    this.held = 0;
    if (!blocked()) this.shut.add(pedal);
    return this.shut.size === 2 && this.help(p);
  }

  /** Was it helped at this place before? */
  private wasHelped(p: { x: number; z: number }): boolean { return Math.hypot(p.x - this.helped.x, p.z - this.helped.z) <= MOVED_M; }

  /** Note the help given here, so that the next one in the same place waits twice as long. */
  private help(p: { x: number; z: number }): true {
    this.helped = { x: p.x, z: p.z, slower: Math.min(MAX_SLOWER, this.wasHelped(p) ? this.helped.slower * 2 : 2) };
    this.side = this.held = 0;
    this.shut.clear();
    return true;
  }
}
