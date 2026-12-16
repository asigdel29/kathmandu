/** Track the last deliberate input, not a key or a stick the player still holds. */
import { newPadFrame, type PadFrame } from './padMap.ts';

/** The keyboard and mouse, a gamepad, or a finger. */
export type InputDevice = 'keys' | 'pad' | 'touch';

/** The analog controls after the dead zones in padMap. */
const AXES = ['moveX', 'moveY', 'lookX', 'lookY', 'throttle'] as const;
/** A small change of pressure alone must not switch a keyboard prompt back to the pad. */
const AXIS_CHANGE = 0.08;

/** Selects the device for the HUD without dispatching more input events. */
export class DeviceWatch {
  /** The device to return to if the gamepad disconnects. */
  private direct: 'keys' | 'touch';
  /** Whether a new pad action followed the last key or pointer event. */
  private padActive = false;
  /** The browser reuses its pad frame, so keep the last values here. */
  private previous?: PadFrame;

  /** The device used last, or the primary pointer before the first action. */
  get device(): InputDevice { return this.padActive ? 'pad' : this.direct; }

  /** Listen before the menus, but ignore the key events the game sends for a pad or finger. */
  constructor(target: EventTarget, coarse: boolean) {
    this.direct = coarse ? 'touch' : 'keys';
    target.addEventListener('keydown', (e) => {
      if (!e.isTrusted || (e as KeyboardEvent).repeat) return;
      this.direct = 'keys';
      this.padActive = false;
    }, { passive: true, capture: true });
    target.addEventListener('pointerdown', (e) => {
      if (!e.isTrusted) return;
      this.direct = (e as PointerEvent).pointerType === 'touch' ? 'touch' : 'keys';
      this.padActive = false;
    }, { passive: true, capture: true });
  }

  /** Count new presses, changes of direction and pushes, but not releases or drift. */
  readPad(pad: PadFrame | undefined): void {
    if (!pad) {
      if (!this.previous) return;
      this.padActive = false;
      this.previous = undefined;
      return;
    }
    const last = this.previous ??= newPadFrame();
    for (const key of pad.keys) if (!last.keys.includes(key)) this.padActive = true;
    last.keys.length = 0;
    for (const key of pad.keys) last.keys.push(key);
    for (const axis of AXES) {
      const value = pad[axis];
      const change = Math.abs(value) - Math.abs(last[axis]);
      if (value !== 0 && (value * last[axis] <= 0 || change >= AXIS_CHANGE)) {
        this.padActive = true;
        last[axis] = value;
      } else if (change < 0) last[axis] = value;
    }
  }
}
