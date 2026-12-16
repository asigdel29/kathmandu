/** Checks the maths of the touch stick: where the knob sits for a drag and what the stick reads there. */
import { describe, expect, it } from 'vitest';
import { newStickValue, stickFromDrag, TOUCH_DEAD_ZONE } from './virtualStick.ts';

const R = 50;

describe('the virtual stick', () => {
  it('reads zero at the centre and inside the dead zone, and still moves the knob there', () => {
    expect(stickFromDrag(0, 0, R)).toEqual({ x: 0, y: 0, knobX: 0, knobY: 0, magnitude: 0 });
    const v = stickFromDrag(R * TOUCH_DEAD_ZONE * 0.5, 0, R);
    expect(v.x).toBe(0);
    expect(v.y).toBe(0);
    expect(v.knobX).toBeCloseTo(R * TOUCH_DEAD_ZONE * 0.5, 6);
  });
  it('a drag up the screen is forward and a drag right is right', () => {
    const up = stickFromDrag(0, -R, R);
    expect(up.x).toBeCloseTo(0, 6);
    expect(up.y).toBeCloseTo(1, 6);
    const right = stickFromDrag(R, 0, R);
    expect(right.x).toBeCloseTo(1, 6);
    expect(right.y).toBeCloseTo(0, 6);
  });
  it('grows from zero at the dead zone to one at the rim', () => {
    const mid = (1 + TOUCH_DEAD_ZONE) / 2;
    const v = stickFromDrag(R * mid, 0, R);
    expect(v.x).toBeCloseTo(0.5, 6);
    expect(v.magnitude).toBeCloseTo(0.5, 6);
  });
  it('holds the knob on the rim for a drag past it, in the direction of the drag', () => {
    const v = stickFromDrag(3 * R, -4 * R, R);
    expect(Math.hypot(v.knobX, v.knobY)).toBeCloseTo(R, 6);
    expect(v.knobX).toBeCloseTo(0.6 * R, 6);
    expect(v.knobY).toBeCloseTo(-0.8 * R, 6);
    expect(v.x).toBeCloseTo(0.6, 6);
    expect(v.y).toBeCloseTo(0.8, 6);
    expect(v.magnitude).toBeCloseTo(1, 6);
  });
  it('writes into the value it is given', () => {
    const out = newStickValue();
    expect(stickFromDrag(R, 0, R, TOUCH_DEAD_ZONE, out)).toBe(out);
    expect(out.x).toBeCloseTo(1, 6);
  });
});
