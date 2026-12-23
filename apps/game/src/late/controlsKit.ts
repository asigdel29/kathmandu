/**
 * The gamepad and the two-thumb touch controls as one late part: the first frame needs neither, so their code and their
 * stylesheet load once that frame is out (with the interface's chunk, `late/uiKit`). `main.ts` installs it once.
 */
import touchCss from '../input/touchControls.css?inline';
import { Gamepads } from '../input/Gamepads.ts';
import type { HapticMoment } from '../input/haptics.ts';
import type { Input } from '../input/Input.ts';
import { KeyLatch, type KeyEmit } from '../input/KeyLatch.ts';
import { type ControlsContext, TouchControls } from '../input/TouchControls.ts';

export type { ControlsContext, ControlsMode } from '../input/TouchControls.ts';
export { ActionPromptTag } from '../ui/actionPrompt.ts';

// the stylesheet comes inside the chunk's own file: one request, and nothing waits on a second
document.head.append(Object.assign(document.createElement('style'), { textContent: touchCss }));

/** How fast the right stick turns the camera at full travel, in mouse pixels a second (the chase camera reads pixels). */
export const PAD_LOOK_PX_PER_S = 1000;
/** The longest frame the right stick is paid for, seconds: a stalled frame does not spin the camera. */
const MAX_LOOK_STEP_S = 0.05;

/** A value held to full travel either way. */
const unit = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);

/** A key event as the keyboard sends it: the listeners of the game (and of its cards) cannot tell it from a real key. */
const sendKey: KeyEmit = (type, code) => {
  document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
};

/**
 * Put the gamepad and the touch layout on the game's input. They write the state the keyboard and the mouse write (keys as
 * key events, sticks into `Input.analog`, the camera into `Input.lookDelta`) from `Input.poll`, which the game calls at the
 * start of each frame: what a device says is read in the frame it is said in. `context` tells the moment the game is in.
 */
export function installControls(input: Input, context: () => ControlsContext): void {
  const pads = new Gamepads();
  const latch = new KeyLatch(sendKey);
  const keys: string[] = [];
  const coarse = matchMedia('(pointer: coarse)');
  let touch: TouchControls | undefined;
  /** The touch layout exists exactly while the pointer is coarse (a tablet can gain or lose a mouse). */
  const fitPointer = (): void => {
    if (coarse.matches) touch ??= new TouchControls(document.body, input.lookDelta, sendKey);
    else {
      touch?.dispose();
      touch = undefined;
    }
  };
  fitPointer();
  coarse.addEventListener('change', fitPointer);
  // Haptics: a crash, a landing, getting in and out of a ride, a fare paid. Its code is a part of its own, asked for only once there is
  // something to pulse (a gamepad, or a touch screen): a desktop with a mouse never loads it.
  let feel: ((m: HapticMoment, dt: number, now: number) => void) | undefined;
  let feelAsked = false;
  let last = performance.now();
  input.poll = (): void => {
    const now = performance.now();
    const span = Math.max(0, (now - last) / 1000);
    const dt = Math.min(MAX_LOOK_STEP_S, span);
    last = now;
    const moment = context();
    const exploring = moment.mode === 'explore';
    const pad = pads.read(exploring);
    touch?.sync(moment);
    const stick = touch?.stick;
    keys.length = 0;
    if (pad) for (const code of pad.keys) keys.push(code);
    if (touch?.running && !keys.includes('ShiftLeft')) keys.push('ShiftLeft');
    input.analog.x = unit((pad?.moveX ?? 0) + (stick?.x ?? 0));
    input.analog.y = unit((pad?.moveY ?? 0) + (stick?.y ?? 0));
    input.analog.throttle = pad?.throttle ?? 0;
    if (pad && (pad.keys.length > 0 || pad.moveX !== 0 || pad.moveY !== 0 || pad.lookX !== 0 || pad.lookY !== 0 || pad.throttle !== 0)) input.lastDevice = 'pad';
    if (pad) {
      input.lookDelta.x += pad.lookX * PAD_LOOK_PX_PER_S * dt;
      input.lookDelta.y += pad.lookY * PAD_LOOK_PX_PER_S * dt;
    }
    latch.set(keys);
    if (!feelAsked && (pads.current || coarse.matches)) {
      feelAsked = true;
      void import('./hapticsKit.ts').then((k) => { feel = k.installHaptics(() => pads.current, coarse); }, () => { /* no haptics: the game plays on */ });
    }
    feel?.(moment, span, now); // the whole frame: a crash is a loss of speed per second
  };
}
