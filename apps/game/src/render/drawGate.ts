/** How long the picture keeps drawing once the world is held: paper still finishing its rise (about 2.5 s) settles in this. */
export const SETTLE_MS = 3000;
/** While the world is held and settled, the interface still ticks this often (clock text, a card opening) unless input arrives sooner. */
export const UI_TICK_MS = 250;

export interface GateState {
  /** The tab is not visible. */
  hidden: boolean;
  /** The world is held: the pause menu, the mission list or the map is open, so nothing in the world moves. */
  held: boolean;
}

/**
 * Decides, once per frame, whether anything needs drawing. A running world draws every frame (traffic, people, wind
 * and the river keep moving). A held world draws only while it settles: the paper that was mid-rise when it was held
 * finishes, then the picture is still and drawing stops until something changes (`poke`). A hidden tab never draws.
 */
export class DrawGate {
  private drawUntil = -Infinity;
  private wasHeld = false;
  private active = true;
  private lastUi = -Infinity;

  shouldDraw(now: number, s: GateState): boolean {
    if (s.hidden) return false;
    if (!s.held) { this.wasHeld = false; return true; }
    if (!this.wasHeld) { this.wasHeld = true; this.drawUntil = Math.max(this.drawUntil, now + SETTLE_MS); }
    return now < this.drawUntil;
  }

  /** Something on screen changed outside the world's own clock (a resize, the tab shown, a tile arriving): draw for `forMs` more. */
  poke(now: number, forMs = SETTLE_MS): void {
    this.drawUntil = Math.max(this.drawUntil, now + forMs);
    this.active = true;
  }

  /** Input arrived (a key, a press, the wheel, a drag): the interface ticks on the next frame. */
  activity(): void { this.active = true; }

  /** On a held, settled screen: should the interface tick now? */
  uiDue(now: number): boolean {
    if (!this.active && now - this.lastUi < UI_TICK_MS) return false;
    this.active = false;
    this.lastUi = now;
    return true;
  }
}
