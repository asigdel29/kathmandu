/**
 * The gamepad mapping (the standard layout of the Gamepad API), as plain functions with no browser in them: the dead zones
 * of the sticks and the triggers, the table that gives each button a key of the game, and what one reading of a pad asks for.
 * A button is a key: it goes through the key path the keyboard uses, so every part that answers a key answers the pad too.
 */

/** The part of a stick's travel around its centre that reads as zero: a worn stick does not rest at exactly zero. */
export const STICK_DEAD_ZONE = 0.18;
/** The part of a trigger's travel that reads as zero: a finger resting on it does not drive. */
export const TRIGGER_DEAD_ZONE = 0.06;
/** How far the left stick is pushed (after its dead zone) before the walker runs. */
export const RUN_AT = 0.9;
/** How far a stick is pushed before it holds a key of the map camera (Explore has keys, not analog axes). */
export const EXPLORE_KEY_AT = 0.5;

/** The buttons of the standard layout, by index. */
export const PAD_BUTTON = {
  a: 0, b: 1, x: 2, y: 3, leftBumper: 4, rightBumper: 5, leftTrigger: 6, rightTrigger: 7, back: 8, start: 9,
  leftStick: 10, rightStick: 11, up: 12, down: 13, left: 14, right: 15,
} as const;

/**
 * The key each button holds. The face buttons: enter or leave a vehicle, Photo mode, the horn, the map. The triggers are
 * not here: they are the throttle and the brake, read as analog values.
 */
export const PAD_BUTTON_KEYS: Readonly<Record<number, string>> = {
  [PAD_BUTTON.a]: 'KeyE',
  [PAD_BUTTON.b]: 'KeyC',
  [PAD_BUTTON.x]: 'KeyH',
  [PAD_BUTTON.y]: 'KeyM',
  [PAD_BUTTON.leftBumper]: 'KeyV',
  [PAD_BUTTON.rightBumper]: 'Space',
  [PAD_BUTTON.back]: 'KeyJ',
  [PAD_BUTTON.start]: 'Escape',
  [PAD_BUTTON.leftStick]: 'KeyN',
  [PAD_BUTTON.rightStick]: 'KeyF',
  [PAD_BUTTON.up]: 'KeyG',
  [PAD_BUTTON.down]: 'Enter',
  [PAD_BUTTON.left]: 'KeyB',
  [PAD_BUTTON.right]: 'KeyT',
};

/** The state of one pad as the browser reports it; the part of `Gamepad` this mapping reads. */
export interface PadSnapshot {
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

/** What one reading of a pad asks of the game. */
export interface PadFrame {
  /** Left stick, right is positive: strafe on foot, steer at the wheel. */
  moveX: number;
  /** Left stick, away from the player is positive: forward on foot. */
  moveY: number;
  /** Right stick, right is positive: turns the camera. */
  lookX: number;
  /** Right stick, toward the player is positive: tilts the camera, like the mouse moved down. */
  lookY: number;
  /** Right trigger less left trigger: forward, or brake and reverse. */
  throttle: number;
  /** The keys the pad holds in this reading. */
  keys: string[];
}

/** A frame that asks for nothing. */
export const newPadFrame = (): PadFrame => ({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, throttle: 0, keys: [] });

/** One axis with its dead zone taken out: zero inside it, then growing from zero to one at full travel. */
export function axisDeadZone(value: number, deadZone = STICK_DEAD_ZONE): number {
  if (!(Math.abs(value) > deadZone)) return 0;
  const travel = Math.min(1, (Math.abs(value) - deadZone) / (1 - deadZone));
  return value < 0 ? -travel : travel;
}

/** A stick with a round dead zone: the direction is kept and the length runs from zero at the zone's edge to one. */
export function stickDeadZone(x: number, y: number, deadZone = STICK_DEAD_ZONE, out = { x: 0, y: 0 }): { x: number; y: number } {
  const length = Math.hypot(x, y);
  const travel = axisDeadZone(length, deadZone);
  const scale = travel > 0 ? travel / length : 0;
  out.x = x * scale;
  out.y = y * scale;
  return out;
}

const left = { x: 0, y: 0 };
const right = { x: 0, y: 0 };

/** The key of the map camera a stick or trigger value holds, if it is pushed far enough. */
function exploreKey(value: number, negative: string, positive: string, keys: string[]): void {
  if (value <= -EXPLORE_KEY_AT) keys.push(negative);
  else if (value >= EXPLORE_KEY_AT) keys.push(positive);
}

/**
 * Read a pad. On foot and in a vehicle the sticks and the triggers are analog; in Explore (`exploring`) they hold the keys of
 * the map camera (pan, turn, tilt, zoom), which has no analog axes. The buttons hold their keys in both.
 */
export function readPad(pad: PadSnapshot, exploring: boolean, out: PadFrame = newPadFrame()): PadFrame {
  const keys = out.keys;
  keys.length = 0;
  stickDeadZone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, STICK_DEAD_ZONE, left);
  stickDeadZone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, STICK_DEAD_ZONE, right);
  const forward = axisDeadZone(pad.buttons[PAD_BUTTON.rightTrigger]?.value ?? 0, TRIGGER_DEAD_ZONE);
  const back = axisDeadZone(pad.buttons[PAD_BUTTON.leftTrigger]?.value ?? 0, TRIGGER_DEAD_ZONE);
  for (let i = 0; i < pad.buttons.length; i++) {
    const code = PAD_BUTTON_KEYS[i];
    if (code !== undefined && pad.buttons[i]!.pressed) keys.push(code);
  }
  if (exploring) {
    out.moveX = 0;
    out.moveY = 0;
    out.lookX = 0;
    out.lookY = 0;
    out.throttle = 0;
    exploreKey(left.x, 'KeyA', 'KeyD', keys);
    exploreKey(left.y, 'KeyW', 'KeyS', keys);
    exploreKey(right.x, 'KeyQ', 'KeyE', keys);
    exploreKey(right.y, 'PageUp', 'PageDown', keys);
    exploreKey(forward - back, 'KeyF', 'KeyR', keys);
    return out;
  }
  out.moveX = left.x;
  out.moveY = -left.y + 0; // the browser reports a stick pushed away as negative
  out.lookX = right.x;
  out.lookY = right.y;
  out.throttle = forward - back;
  if (Math.hypot(left.x, left.y) >= RUN_AT) keys.push('ShiftLeft');
  return out;
}
