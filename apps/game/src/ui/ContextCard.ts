/**
 * The card for a lost drawing context (render/contextLoss.ts). It loads only when the context goes.
 *
 * Lost: "The picture stopped. Reload to continue." with a Reload button; the game saved before the card shows.
 * Back: the loop draws again. When some paper gave its CPU copy back, the card stays and says so, with Continue
 * beside Reload; else the card goes.
 */
import { Card, h, pressable } from './Cards.ts';
import { heading, sheet } from './parts.ts';

export class ContextCard {
  private readonly card: Card;
  private readonly line = h('p', { class: 'line' });
  private readonly cont = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Continue' }));

  constructor(root: HTMLElement, onReload: () => void) {
    const reload = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: 'Reload' }));
    const hinge = h('div', { class: 'stack context' }, sheet('back1'),
      h('div', { class: 'sheet front' }, heading('चित्र रोकियो', 'Picture stopped'), this.line, h('div', { class: 'menu' }, reload, this.cont)));
    this.card = new Card(h('div', { class: 'center context-lost', role: 'alertdialog', 'aria-label': 'Picture stopped' }, hinge), hinge, 'top');
    pressable(reload, onReload);
    pressable(this.cont, () => this.card.set(false, 'pointer'));
    root.append(this.card.outer);
  }

  /** The context is gone. */
  lost(): void {
    this.line.textContent = 'The picture stopped. Reload to continue.';
    this.cont.hidden = true;
    this.card.set(true, 'system');
  }

  /** The context is back; `missing` when some paper cannot be drawn again until a reload. */
  back(missing: boolean): void {
    if (!missing) { this.card.set(false, 'system'); return; }
    this.line.textContent = 'The picture is back. Some paper is missing until you reload.';
    this.cont.hidden = false;
    this.card.set(true, 'system');
  }
}
