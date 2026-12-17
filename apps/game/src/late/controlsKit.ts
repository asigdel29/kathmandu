/**
 * The gamepad and the two-thumb touch controls as one late part: the first frame needs neither, so their code and their
 * stylesheet load once that frame is out (with the interface's chunk, `late/uiKit`). `main.ts` installs it once.
 */
import touchCss from '../input/touchControls.css?inline';
import promptCss from '../ui/actionPrompt.css?inline';
import type { VehicleKind } from '@ktm/schema/vehicle-types';
import { PromptState } from '../ui/actionPrompt.ts';
import { ActionPromptTag } from '../ui/ActionPromptTag.ts';
import type { FirstStep } from '../ui/firstSteps.ts';
import { FirstStepTag } from '../ui/FirstStepTag.ts';
import { DeviceWatch } from '../input/DeviceWatch.ts';
import { Gamepads } from '../input/Gamepads.ts';
import type { GameKeyEvent, Input } from '../input/Input.ts';
import { KeyLatch, type KeyEmit } from '../input/KeyLatch.ts';
import { type ControlsMode, TouchControls } from '../input/TouchControls.ts';

// the stylesheet comes inside the chunk's own file: one request, and nothing waits on a second
document.head.append(Object.assign(document.createElement('style'), { textContent: touchCss + promptCss }));

/** How fast the right stick turns the camera at full travel, in mouse pixels a second (the chase camera reads pixels). */
export const PAD_LOOK_PX_PER_S = 1000;
/** The longest frame the right stick is paid for, seconds: a stalled frame does not spin the camera. */
const MAX_LOOK_STEP_S = 0.05;

/** A value held to full travel either way. */
const unit = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);

/** Use the same key path as the keyboard, but release only the key this control held. */
const sendKey = (device: 'pad' | 'touch'): KeyEmit => (type, code) => {
  const event: GameKeyEvent = new KeyboardEvent(type, { code, bubbles: true, cancelable: true });
  event.gameDevice = device;
  document.body.dispatchEvent(event);
};

/** Update the touch buttons, the action and the first steps from one reach check and one input device. */
export type SyncControls = (mode: ControlsMode, near: VehicleKind | undefined, covered: boolean, step?: FirstStep) => void;

/**
 * Put the gamepad and the touch layout on the game's input. They write the state the keyboard and the mouse write (keys as
 * key events, sticks into `Input.analog`, the camera into `Input.lookDelta`) from `Input.poll`, which the game calls at the
 * start of each frame. Only the gamepad needs to know which camera is active before the player moves.
 * The prompt for the action in reach comes with them, as a tag in `hud`: it shows the control of the device used last.
 */
export function installControls(input: Input, exploring: () => boolean, hud: HTMLElement, skipSteps: () => void): SyncControls {
  const pads = new Gamepads();
  const padKeys = new KeyLatch(sendKey('pad'));
  const sendTouch = sendKey('touch');
  const touchKeys = new KeyLatch(sendTouch);
  const run = ['ShiftLeft'];
  const none: string[] = [];
  const coarse = matchMedia('(pointer: coarse)');
  const devices = new DeviceWatch(window, coarse.matches);
  const prompt = new PromptState(new ActionPromptTag(hud));
  let guide: FirstStepTag | undefined;
  let touch: TouchControls | undefined;
  /** The touch layout exists exactly while the pointer is coarse (a tablet can gain or lose a mouse). */
  const fitPointer = (): void => {
    if (coarse.matches) touch ??= new TouchControls(document.body, input.lookDelta, sendTouch);
    else {
      touch?.dispose();
      touch = undefined;
    }
  };
  fitPointer();
  coarse.addEventListener('change', fitPointer);
  let last = performance.now();
  input.poll = (): void => {
    const now = performance.now();
    const dt = Math.min(MAX_LOOK_STEP_S, Math.max(0, (now - last) / 1000));
    last = now;
    const pad = pads.read(exploring());
    devices.readPad(pad);
    const stick = touch?.stick;
    input.analog.x = unit((pad?.moveX ?? 0) + (stick?.x ?? 0));
    input.analog.y = unit((pad?.moveY ?? 0) + (stick?.y ?? 0));
    input.analog.throttle = pad?.throttle ?? 0;
    if (pad) {
      input.lookDelta.x += pad.lookX * PAD_LOOK_PX_PER_S * dt;
      input.lookDelta.y += pad.lookY * PAD_LOOK_PX_PER_S * dt;
    }
    padKeys.set(pad?.keys ?? none);
    touchKeys.set(touch?.running ? run : none);
  };
  return (mode, near, covered, step) => {
    touch?.sync(mode, near !== undefined);
    prompt.sync(covered ? undefined : mode, near, devices.device);
    if (step && !covered) guide ??= new FirstStepTag(hud, skipSteps);
    guide?.sync(covered ? undefined : step, mode, devices.device, near !== undefined);
  };
}
