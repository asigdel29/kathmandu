/** Checks the gamepad mapping: the dead zones of the axes, the button to key table and what one reading of a pad asks for. */
import { describe, expect, it } from 'vitest';
import { TRACKED } from './Input.ts';
import { axisDeadZone, newPadFrame, PAD_BUTTON_KEYS, type PadSnapshot, readPad, RUN_AT, STICK_DEAD_ZONE, stickDeadZone, TRIGGER_DEAD_ZONE } from './padMap.ts';
import { EXPLORE_KEYS } from '../ui/ExploreUi.ts';

/** A pad at rest with the standard layout: four axes, seventeen buttons. */
const pad = (over: { axes?: number[]; down?: number[]; values?: Record<number, number> } = {}): PadSnapshot => ({
  axes: over.axes ?? [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, (_, i) => {
    const value = over.values?.[i] ?? (over.down?.includes(i) ? 1 : 0);
    return { pressed: value > 0.5, value };
  }),
});

describe('axis dead zones', () => {
  it('reads zero inside the dead zone, on both sides', () => {
    expect(axisDeadZone(0)).toBe(0);
    expect(axisDeadZone(STICK_DEAD_ZONE * 0.99)).toBe(0);
    expect(axisDeadZone(-STICK_DEAD_ZONE * 0.99)).toBe(0);
  });
  it('starts from zero at the edge of the dead zone and reaches one at full travel', () => {
    expect(axisDeadZone(STICK_DEAD_ZONE + 1e-6)).toBeCloseTo(0, 4);
    expect(axisDeadZone(1)).toBe(1);
    expect(axisDeadZone(-1)).toBe(-1);
    const half = (1 + STICK_DEAD_ZONE) / 2;
    expect(axisDeadZone(half)).toBeCloseTo(0.5, 6);
    expect(axisDeadZone(-half)).toBeCloseTo(-0.5, 6);
  });
  it('clamps a value past full travel and reads a missing axis as zero', () => {
    expect(axisDeadZone(1.4)).toBe(1);
    expect(axisDeadZone(-3)).toBe(-1);
    expect(axisDeadZone(Number.NaN)).toBe(0);
  });
  it('takes its own width (the triggers use a narrow one)', () => {
    expect(axisDeadZone(0.1, TRIGGER_DEAD_ZONE)).toBeGreaterThan(0);
    expect(axisDeadZone(0.1, 0.2)).toBe(0);
  });
  it('is round for a stick: a diagonal inside the circle is zero, and the direction is kept outside it', () => {
    const inside = stickDeadZone(0.12, 0.12, 0.18);
    expect(inside.x).toBe(0);
    expect(inside.y).toBe(0);
    const out = stickDeadZone(0.6, 0.8, 0.18);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1, 6);
    expect(out.x / out.y).toBeCloseTo(0.75, 6);
    const over = stickDeadZone(1, 1, 0.18);
    expect(Math.hypot(over.x, over.y)).toBeCloseTo(1, 6);
  });
});

describe('the button to key table', () => {
  it('puts enter or leave, Photo mode, the horn and the map on the face buttons', () => {
    expect(PAD_BUTTON_KEYS[0]).toBe('KeyE');
    expect(PAD_BUTTON_KEYS[1]).toBe(EXPLORE_KEYS.photo);
    expect(PAD_BUTTON_KEYS[2]).toBe('KeyH');
    expect(PAD_BUTTON_KEYS[3]).toBe('KeyM');
  });
  it('keeps the triggers for the throttle and the brake: they have no key', () => {
    expect(PAD_BUTTON_KEYS[6]).toBeUndefined();
    expect(PAD_BUTTON_KEYS[7]).toBeUndefined();
  });
  it('names only keys the game listens for, each one time', () => {
    const outside = new Set<string>([EXPLORE_KEYS.photo, 'Escape', 'Enter']);
    const codes = Object.values(PAD_BUTTON_KEYS);
    for (const code of codes) expect(TRACKED.has(code) || outside.has(code), code).toBe(true);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('one reading of a pad', () => {
  it('asks for nothing at rest', () => {
    const f = readPad(pad(), false);
    expect(f).toEqual({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, throttle: 0, keys: [] });
  });
  it('on foot or at the wheel: the left stick moves and steers, the right stick looks, the triggers drive', () => {
    const f = readPad(pad({ axes: [1, -1, 0.59, 0], values: { 7: 1, 6: 0.25 } }), false);
    expect(f.moveX).toBeGreaterThan(0.7);
    expect(f.moveY).toBeGreaterThan(0.7); // the stick pushed away from the player is forward
    expect(f.lookX).toBeCloseTo(0.5, 6);
    expect(f.lookY).toBe(0);
    expect(readPad(pad({ axes: [0, 0, 0, -0.59] }), false).lookY).toBeCloseTo(-0.5, 6); // the dead zone is round, so each axis is checked alone
    expect(f.throttle).toBeCloseTo(1 - axisDeadZone(0.25, TRIGGER_DEAD_ZONE), 6);
  });
  it('the left trigger alone brakes, then reverses', () => {
    expect(readPad(pad({ values: { 6: 1 } }), false).throttle).toBe(-1);
  });
  it('holds every pressed button as its key, and runs at full stick', () => {
    const f = readPad(pad({ down: [0, 2], axes: [0, -1, 0, 0] }), false);
    expect([...f.keys].sort()).toEqual(['KeyE', 'KeyH', 'ShiftLeft']);
    const slow = readPad(pad({ axes: [0, -(RUN_AT - 0.2), 0, 0] }), false);
    expect(slow.keys).toEqual([]);
  });
  it('in Explore the sticks and the triggers hold the map camera keys and leave the analog values at zero', () => {
    const f = readPad(pad({ axes: [-1, -1, 1, 1], values: { 7: 1 } }), true);
    expect([f.moveX, f.moveY, f.lookX, f.lookY, f.throttle]).toEqual([0, 0, 0, 0, 0]);
    expect([...f.keys].sort()).toEqual(['KeyA', 'KeyE', 'KeyR', 'KeyW', 'PageDown'].sort());
    const back = readPad(pad({ axes: [1, 1, -1, -1], values: { 6: 1 } }), true);
    expect([...back.keys].sort()).toEqual(['KeyD', 'KeyF', 'KeyQ', 'KeyS', 'PageUp'].sort());
  });
  it('writes into the frame it is given, so a frame allocates nothing', () => {
    const out = newPadFrame();
    const keys = out.keys;
    readPad(pad({ down: [0] }), false, out);
    expect(readPad(pad(), false, out)).toBe(out);
    expect(out.keys).toBe(keys);
    expect(out.keys).toEqual([]);
  });
  it('reads a pad with fewer axes or buttons than the standard layout', () => {
    const f = readPad({ axes: [0.9], buttons: [{ pressed: true, value: 1 }] }, false);
    expect(f.moveX).toBeGreaterThan(0.8);
    expect(f.keys).toEqual(['KeyE']);
  });
});
