/**
 * The credits screen: a paper card that lists every attribution of `credits.ts`, opened from a "Credits" button it
 * adds to the pause menu. It is part of the late interface chunk (`late/uiKit.ts`): the code of the first frame does
 * not know it, so it adds no byte before the first frame. Its stylesheet travels inside the same chunk.
 */
import { Card, h } from './Cards.ts';
import { CREDITS, type Credit } from './credits.ts';
import creditsCss from './credits.css?inline';
import type { Trigger } from './motion.ts';
import { cap, heading, sheet } from './parts.ts';

/** The pause menu's dialog, as `Menus.ts` labels it. */
const PAUSE_DIALOG = '[aria-label="Paused"]';
/** Set on the body while the credits are open; the stylesheet hides the pause menu under it. */
const OPEN_CLASS = 'credits-open';

/** One attribution as a list item: the subject, the name (a link when the source has a page) and the licence. */
function creditItem(c: Credit): HTMLElement {
  const who = c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer', text: c.who }) : h('span', { text: c.who });
  return h('li', {}, h('span', { class: 'what', text: `${c.what}: ` }), who, c.licence ? h('span', { text: ` (${c.licence})` }) : null);
}

/** The card's sheet: a heading, the groups of `CREDITS` in a part that scrolls in a short window, and the foot with the close button. */
function creditsSheet(close: HTMLElement): HTMLElement {
  const groups = CREDITS.flatMap((s) => [
    h('div', { class: 'cr-label', text: s.title }),
    h('ul', { class: 'cr-list' }, ...s.credits.map(creditItem)),
    s.note ? h('p', { class: 'cr-note', text: s.note }) : null,
  ]);
  return h('div', { class: 'sheet front' }, heading('श्रेय', 'Credits'),
    h('p', { class: 'line', text: 'Kathmandu in paper uses open data and open code. Thank you to the people who make them.' }),
    h('div', { class: 'cr-body', tabindex: '0' }, ...groups),
    h('div', { class: 'foot' }, h('span', { text: 'Game code: MIT licence.' }), close));
}

/**
 * Build the credits card and its button, once the pause menu is in `root`. A pointer press tilts the card open and a
 * key opens it at once (ui/motion.ts). Esc or the close button closes it; so does the end of the pause.
 */
function build(root: HTMLElement, pause: HTMLElement, menu: HTMLElement): void {
  document.head.append(Object.assign(document.createElement('style'), { textContent: creditsCss }));
  const openBtn = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Credits' }));
  const closeBtn = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: 'Close' }), cap('Esc'));
  const hinge = h('div', { class: 'stack credits' }, sheet('back2'), sheet('back1'), creditsSheet(closeBtn));
  const card = new Card(h('div', { class: 'center credits-wrap', role: 'dialog', 'aria-label': 'Credits' }, hinge), hinge, 'top');

  /** A click with `detail` 0 comes from the keyboard: a key never animates. */
  const triggerOf = (e: MouseEvent): Trigger => (e.detail > 0 ? 'pointer' : 'key');
  const open = (trigger: Trigger): void => {
    card.set(true, trigger);
    document.body.classList.add(OPEN_CLASS);
    closeBtn.focus({ preventScroll: true });
  };
  const close = (trigger: Trigger): void => {
    if (!card.isOpen) return;
    card.set(false, trigger);
    document.body.classList.remove(OPEN_CLASS);
    // a key gets the focus back where it was; a pointer press gives the keyboard back to the game
    if (trigger === 'key' && pause.dataset.open === 'true') openBtn.focus({ preventScroll: true });
    else closeBtn.blur();
  };
  openBtn.addEventListener('click', (e) => { open(triggerOf(e)); });
  closeBtn.addEventListener('click', (e) => { close(triggerOf(e)); });
  // While the card is open the keys are its own: Esc closes it, and no key reaches the game under it (P would
  // resume a game the player cannot see). Tab, Enter and Space keep what the browser does with them.
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (!card.isOpen) return;
    e.stopImmediatePropagation();
    if (e.code === 'Escape') { e.preventDefault(); close('key'); }
  }, { capture: true });
  // The credits belong to the pause menu: when the pause ends by any way, they go with it.
  new MutationObserver(() => { if (pause.dataset.open !== 'true') close('key'); }).observe(pause, { attributes: true, attributeFilter: ['data-open'] });

  menu.append(openBtn);
  root.append(card.outer);
}

/**
 * Add the credits screen to the paper interface in `root`. The pause menu is built by the code of the first frame;
 * when this chunk arrives before it, the screen waits for it.
 */
export function mountCredits(root: HTMLElement | null = document.getElementById('paper-ui')): void {
  if (!root) return;
  const tryBuild = (): boolean => {
    const pause = root.querySelector<HTMLElement>(PAUSE_DIALOG);
    const menu = pause?.querySelector<HTMLElement>('.menu');
    if (!pause || !menu) return false;
    build(root, pause, menu);
    return true;
  };
  if (tryBuild()) return;
  const waiting = new MutationObserver(() => { if (tryBuild()) waiting.disconnect(); });
  waiting.observe(root, { childList: true });
}
