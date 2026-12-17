/** One quiet paper tag for the first visit. Only Skip takes input away from the world. */
import type { InputDevice } from '../input/DeviceWatch.ts';
import type { ControlsMode } from '../input/TouchControls.ts';
import { h, pressable } from './Cards.ts';
import { type FirstStep, stepHint } from './firstSteps.ts';

/** The number on the tab stays separate from the control name. */
const NUMBER: Record<FirstStep, string> = { move: '1 / 3', look: '2 / 3', enter: '3 / 3' };

/** The guide shares the normal HUD and never pauses the game or takes focus. */
export class FirstStepTag {
  /** The position in the three steps. */
  private readonly number = h('span', { class: 'step-number' });
  /** The one instruction the player can act on now. */
  private readonly words = h('span');
  /** The sheet stays out of the accessibility tree while a menu covers it. */
  private readonly tag = h('div', { id: 'first-step', class: 'tag', hidden: '' },
    h('span', { role: 'status', 'aria-atomic': 'true' }, this.number, ' ', this.words));
  /** A held stick or key must not repeat the announcement or write to the page each frame. */
  private last?: string;

  /** Give players who know the controls a way to dismiss the hints without opening a menu. */
  constructor(parent: HTMLElement, skip: () => void) {
    const button = h('button', { class: 'btn', type: 'button', text: 'Skip', 'aria-label': 'Skip tips' });
    pressable(button, skip);
    this.tag.append(button);
    parent.append(this.tag);
  }

  /** No step while a menu covers the world or the player is in a ride. */
  sync(step: FirstStep | undefined, mode: ControlsMode, device: InputDevice, near: boolean): void {
    const text = step && stepHint(step, mode, device, near);
    if (text === this.last) return;
    this.last = text;
    this.tag.hidden = !text;
    if (!step || !text) return;
    this.tag.dataset.step = step;
    this.number.textContent = NUMBER[step];
    this.words.textContent = text;
  }
}
