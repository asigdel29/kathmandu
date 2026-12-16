/**
 * The prompt for the action in reach as a paper tag of the HUD: a key cap (round for a gamepad button) and the words, low in
 * the middle of the screen. It shows and goes in the frame in which the action comes in reach or leaves it, with no
 * animation: the player meets it at every vehicle, and a repeated action does not animate (docs/paper-spec.md).
 */
import type { InputDevice } from '../input/DeviceWatch.ts';
import type { ActionPrompt, PromptView } from './actionPrompt.ts';
import { h } from './Cards.ts';

/** The single status tag shared by the keyboard and the gamepad. */
export class ActionPromptTag implements PromptView {
  /** The key or button to press. */
  private readonly cap = h('span', { class: 'key' });
  /** The action that press will take. */
  private readonly words = h('span', { class: 'words' });
  /** The tag itself: `role="status"`, so a screen reader says the prompt when it shows. */
  private readonly el = h('div', { id: 'action-prompt', class: 'tag', role: 'status', hidden: '' }, this.cap, ' ', this.words);

  /** Attach the hidden tag once, outside the frame loop. */
  constructor(parent: HTMLElement) { parent.append(this.el); }

  /** Reveal the new action without a transition. */
  show(prompt: ActionPrompt, device: InputDevice): void {
    this.cap.textContent = prompt.glyph;
    this.words.textContent = prompt.text;
    this.el.dataset.device = device;
    this.el.hidden = false;
  }

  /** Remove the action from view and the accessibility tree. */
  hide(): void { this.el.hidden = true; }
}
