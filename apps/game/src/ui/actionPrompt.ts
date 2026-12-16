/**
 * The prompt for the action in reach: the words and the control a HUD tag shows when one press enters a vehicle or leaves a
 * ride. A player on foot beside a taxi otherwise has nothing that says the taxi opens. No part of this file reads or writes
 * the page: `PromptState` decides what shows, and a `PromptView` (`ActionPromptTag`) writes it.
 */
import type { VehicleKind } from '@ktm/schema/vehicle-types';
import type { InputDevice } from '../input/DeviceWatch.ts';
import type { ControlsMode } from '../input/TouchControls.ts';
import { driveLabel } from '../modes/modes.ts';

/** The moment the prompt is for: what the player is doing, and the type of the vehicle in reach on foot. */
export interface PromptMoment {
  /** Explore, Walk or a ride. */
  mode: ControlsMode;
  /** The nearest vehicle the walker can enter. */
  near: VehicleKind | undefined;
}

/** What the tag shows: the cap of the control and the words of the action. */
export interface ActionPrompt {
  /** The active key or button. */
  glyph: string;
  /** The result of one press. */
  text: string;
}

/** The cap of the action control on each device that has one. */
const GLYPH: Readonly<Record<Exclude<InputDevice, 'touch'>, string>> = { keys: 'E', pad: 'A' };

/** The words of the action in reach, or undefined when one press does nothing here. */
function actionText(mode: ControlsMode, near: VehicleKind | undefined): string | undefined {
  if (mode === 'drive') return 'Step out';
  if (mode === 'sail') return 'Step ashore';
  if (mode === 'fly') return 'Land';
  if (mode === 'walk' && near !== undefined) {
    const label = driveLabel(near);
    const properName = near === 'tempo' || near === 'bus' || near === 'bolero';
    return `Enter ${properName ? label : label.toLowerCase()}`;
  }
  return undefined;
}

/**
 * The prompt for a moment and the device the player used last, or null for no prompt. A finger gets none: the touch layout has
 * its own Enter and Exit button in the same moments.
 */
export function actionPrompt(moment: PromptMoment, device: InputDevice): ActionPrompt | null {
  if (device === 'touch') return null;
  const text = actionText(moment.mode, moment.near);
  return text === undefined ? null : { glyph: GLYPH[device], text };
}

/** Where a prompt is shown: the page, or a stand-in for it in a test. */
export interface PromptView {
  /** Show this prompt, with the cap drawn for this device. */
  show(prompt: ActionPrompt, device: InputDevice): void;
  /** Show no prompt. */
  hide(): void;
}

/**
 * What the tag shows now. The game calls `sync` each frame; the view is written only in the call in which the moment or the
 * device changes, so a frame with no change costs three comparisons and makes no object.
 */
export class PromptState {
  /** Previous mode, absent while a menu covers the action. */
  private mode: ControlsMode | undefined;
  /** Previous vehicle in reach. */
  private near: VehicleKind | undefined;
  /** Previous input device. */
  private device: InputDevice | undefined;
  /** A prompt is on the view. */
  private shown = false;

  /** Bind to the one tag the HUD owns. */
  constructor(private readonly view: PromptView) {}

  /** Update at once. No mode means a menu or a hand-off covers the game. */
  sync(mode: ControlsMode | undefined, near: VehicleKind | undefined, device: InputDevice): void {
    if (mode === this.mode && near === this.near && device === this.device) return;
    this.mode = mode;
    this.near = near;
    this.device = device;
    const prompt = mode === undefined ? null : actionPrompt({ mode, near }, device);
    if (prompt) this.view.show(prompt, device);
    else if (this.shown) this.view.hide();
    this.shown = prompt !== null;
  }
}
