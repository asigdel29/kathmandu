/**
 * The prompt for the action in reach: one HUD tag that names what the interact control does now ("E Enter taxi"). Its code
 * comes with the interface's late chunk (`late/controlsKit.ts`): nothing of the first frame needs it.
 */
import type { VehicleKind } from '@ktm/schema/vehicle-types';
import { keymap } from '../input/keymap.ts';
import { h } from './Cards.ts';
import { lang, t } from './strings.late.ts';

/** The device the player used last: the keys and the mouse, a gamepad, or a touch screen. */
export type Device = 'key' | 'pad' | 'touch';

/** The control of the interact action (enter, leave) on each device that has one: the E key by default, the pad's A button (`padMap.ts`). */
export const INTERACT_CONTROL = { key: 'E', pad: 'A' } as const;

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
  // a remapped key prints right
  const control = device === 'key' ? keymap.capOf('KeyE', INTERACT_CONTROL.key) : INTERACT_CONTROL.pad;
  switch (state.mode) {
    case 'walk': return state.near ? { control, text: t(ASTRIDE.has(state.near) ? 'prompt.ride' : 'prompt.enter', { v: t(`veh.${state.near}`) }) } : undefined;
    case 'drive': case 'fly': return { control, text: t('prompt.out') };
    case 'sail': return { control, text: t('prompt.ashore') };
    default: return undefined;
  }
}
/**
 * The tag on the HUD, bottom centre. `show` runs every frame with the moment the game is in: the tag comes in the frame the
 * action comes in reach and goes in the frame it leaves. It never animates (a repeated action) and builds its text only on a change.
 */
export class ActionPromptTag {
  private readonly key = h('span', { class: 'key' });
  private readonly what = h('span', { class: 'what' });
  readonly el = h('div', { class: 'tag reach', hidden: '' }, this.key, this.what);
  /** What the tag was last printed from: nothing is built again until one of these changes. */
  private seen: unknown[] = [];

  constructor(hud: HTMLElement) { hud.append(h('div', { class: 'hud-bc' }, this.el)); }

  /** The moment (undefined: no prompt now, e.g. a menu is open) and the device the player used last. */
  show(state: PromptState | undefined, device: Device): void {
    const next = [state?.mode, state?.near, device, keymap.codeOf('enter'), lang()];
    if (next.every((v, i) => v === this.seen[i])) return;
    this.seen = next;
    const p = state && actionPrompt(state, device);
    if (p) { this.key.textContent = p.control; this.what.textContent = p.text; }
    this.el.hidden = !p;
  }
}
