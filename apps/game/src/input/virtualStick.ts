/**
 * The maths of the touch stick, with no browser in it: a thumb dragged from where it went down gives a knob position and a
 * stick reading. The stick floats: its centre is where the thumb landed, so the handlers need no measure of the page.
 */

/** The part of the stick's radius around its centre that reads as zero: a thumb at rest does not walk. */
export const TOUCH_DEAD_ZONE = 0.14;
/** The radius of the stick's travel, CSS pixels. */
export const TOUCH_STICK_RADIUS_PX = 52;

/** What the stick reads for one thumb position. */
export interface StickValue {
  /** Right is positive, -1 to 1. */
  x: number;
  /** Up the screen (forward) is positive, -1 to 1. */
  y: number;
  /** Where the knob sits from the stick's centre, CSS pixels (never past the rim). */
  knobX: number;
  knobY: number;
  /** How far the stick is pushed past its dead zone, 0 to 1. */
  magnitude: number;
}

/** A stick at rest. */
export const newStickValue = (): StickValue => ({ x: 0, y: 0, knobX: 0, knobY: 0, magnitude: 0 });

/**
 * The stick for a thumb `dx`, `dy` CSS pixels from where it went down (screen axes: down is positive). The knob follows the
 * thumb to the rim and stays on it; the reading grows from zero at the dead zone to one at the rim.
 */
export function stickFromDrag(dx: number, dy: number, radius = TOUCH_STICK_RADIUS_PX, deadZone = TOUCH_DEAD_ZONE, out: StickValue = newStickValue()): StickValue {
  const length = Math.hypot(dx, dy);
  const reach = Math.min(length, radius);
  const onRim = length > 0 ? reach / length : 0;
  out.knobX = dx * onRim;
  out.knobY = dy * onRim;
  const pushed = reach / radius;
  const magnitude = pushed > deadZone ? (pushed - deadZone) / (1 - deadZone) : 0;
  const scale = length > 0 ? magnitude / length : 0;
  out.x = dx * scale;
  out.y = -dy * scale + 0;
  out.magnitude = magnitude;
  return out;
}
