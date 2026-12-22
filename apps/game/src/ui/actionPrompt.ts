/**
 * The prompt for the action in reach: one HUD tag that names what the interact control does now ("E Enter taxi"). Its code
 * comes with the interface's late chunk (`late/controlsKit.ts`): nothing of the first frame needs it.
 */
import type { VehicleKind } from '@ktm/schema/vehicle-types';
import { h } from './Cards.ts';
/** The device the player used last: the keys and the mouse, a gamepad, or a touch screen. */
export type Device = 'key' | 'pad' | 'touch';

/** The control of the interact action (enter, leave) on each device that has one: the E key, the pad's A button (`padMap.ts`). */
export const INTERACT_CONTROL = { key: 'E', pad: 'A' } as const;

/** The name a vehicle has in the prompt. */
const VEHICLE_NAMES: Record<VehicleKind, string> = {
  tempo: 'Safa tempo', taxi: 'taxi', motorbike: 'motorbike', micro: 'microbus', bus: 'Sajha bus', truck: 'truck', scooter: 'scooter',
  rickshaw: 'rickshaw', bolero: 'Bolero jeep', police: 'police jeep', localbus: 'local bus', ebus: 'electric bus', delivery: 'delivery scooter',
  tractor: 'tractor',
};
/** The vehicles the player sits astride: he rides them, he does not enter them. */
const ASTRIDE: ReadonlySet<VehicleKind> = new Set(['motorbike', 'scooter', 'delivery']);

/** What the player is doing, as the prompt needs it, and the vehicle in reach on foot (undefined when none is). */
export interface PromptState { mode: 'explore' | 'walk' | 'drive' | 'sail' | 'fly'; near?: VehicleKind }
/** One prompt: the control to press and what it does. */
export interface Prompt { control: string; text: string }

/**
 * The prompt for the action in reach, or undefined when there is none: on foot beside a vehicle, enter it; in a vehicle or
 * the glider, step out; in a boat, step ashore. On touch there is no tag: the layout's Enter and Exit button is the prompt.
 */
export function actionPrompt(state: PromptState, device: Device): Prompt | undefined {
  if (device === 'touch') return undefined;
  const control = INTERACT_CONTROL[device];
  switch (state.mode) {
    case 'walk': return state.near ? { control, text: `${ASTRIDE.has(state.near) ? 'Ride' : 'Enter'} ${VEHICLE_NAMES[state.near]}` } : undefined;
    case 'drive': case 'fly': return { control, text: 'Step out' };
    case 'sail': return { control, text: 'Step ashore' };
    default: return undefined;
  }
}
/**
 * The tag on the HUD, bottom centre. `show` runs every frame with the moment the game is in: the tag comes in the frame the
 * action comes in reach and goes in the frame it leaves. It never animates (a repeated action) and writes the page only on a change.
 */
export class ActionPromptTag {
  private readonly key = h('span', { class: 'key' });
  private readonly what = h('span', { class: 'what' });
  readonly el = h('div', { class: 'tag reach', hidden: '' }, this.key, this.what);
  private now = '';

  constructor(hud: HTMLElement) { hud.append(h('div', { class: 'hud-bc' }, this.el)); }

  /** The moment (undefined: no prompt now, e.g. a menu is open) and the device the player used last. */
  show(state: PromptState | undefined, device: Device): void {
    const p = state && actionPrompt(state, device);
    const k = p ? `${p.control}|${p.text}` : '';
    if (k === this.now) return;
    this.now = k;
    if (p) { this.key.textContent = p.control; this.what.textContent = p.text; }
    this.el.hidden = !p;
  }
}
