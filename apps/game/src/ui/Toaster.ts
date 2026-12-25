import type { Toast } from '../activities/types.ts';
import { Card, h } from './Cards.ts';
import { dampedDrag, flickDismiss, PausableTimer } from './timing.ts';

const SHOWN_MS = 2800;
const NARRATIVE_MS = 3400;
const MAX_VISIBLE = 3;
/** A hidden tab never ends a transition: the node goes anyway after this long. */
const REMOVE_AFTER_MS = 6000;

interface Live { toast: Toast; card: Card; timer: PausableTimer; closing: boolean }

/**
 * One toast system, mounted once and fed from anywhere (`toaster.show(...)`). Each toast is a paper tag on the shared
 * `Card` (docs/paper-spec.md, Interface motion): it enters by the system tilt from scale .95 and opacity 0, leaves faster
 * than it came, and goes on a flick (more than 0.11 px/ms) or a drag past 80 px, with the pointer captured and extra
 * touches ignored. Timers take their time from `tick()` and so stand still while the page is hidden. The first narrative
 * toast of each kind ("Fare paid", "Momo aayo!") takes the paper rise once; after that it is a plain toast.
 */
export class Toaster {
  readonly root: HTMLElement;
  private live: Live[] = [];
  private risen = new Set<string>();

  constructor(parent: HTMLElement) {
    this.root = h('div', { id: 'toasts', 'aria-live': 'polite' });
    parent.appendChild(this.root);
  }

  get count(): number { return this.live.filter((l) => !l.closing).length; }

  show(t: Toast): void {
    const hinge = h('div', { class: 'tag toast', role: 'status', 'data-tone': t.tone }, h('div', { class: 'toast-text', text: t.text }), t.detail ? h('div', { class: 'toast-detail', text: t.detail }) : null);
    const card = new Card(h('div', { class: 'toast-wrap' }, hinge), hinge, 'bottom');
    this.root.appendChild(card.outer);
    const first = t.tone === 'narrative' && !this.risen.has(t.text);
    if (first) this.risen.add(t.text);
    card.set(true, first ? 'first-time' : 'system');
    const live: Live = { toast: t, card, timer: new PausableTimer(t.tone === 'narrative' ? NARRATIVE_MS : SHOWN_MS, () => this.dismiss(live, 0)), closing: false };
    this.live.push(live);
    this.drag(live);
    // too many are up: the plain ones leave first, the oldest first, and never the one just shown
    const open = this.live.filter((l) => !l.closing);
    const spare = open.slice(0, -1).sort((a, b) => Number(a.toast.tone === 'narrative') - Number(b.toast.tone === 'narrative'));
    for (const l of spare.slice(0, Math.max(0, open.length - MAX_VISIBLE))) this.dismiss(l, 0);
  }

  /**
   * The page's clock: ms since the last call, 0 while the page is hidden or the game is paused. A toast that the sheet holds back behind another
   * (a phone shows one at a time) keeps its time for when it shows.
   */
  tick(dtMs: number): void {
    for (const l of [...this.live]) if (this.live.length < 2 || getComputedStyle(l.card.outer).display !== 'none') l.timer.tick(dtMs);
  }

  private dismiss(l: Live, dx: number): void {
    if (l.closing) return;
    l.closing = true;
    l.timer.cancel();
    const o = l.card.outer;
    // a card that waits undrawn, or that has not begun to show, has no transition to end: it goes at once
    const style = getComputedStyle(o);
    const drawn = style.display !== 'none' && style.opacity !== '0';
    o.classList.remove('snap');
    if (dx !== 0) o.style.transform = `translateX(${Math.sign(dx) * 120}%)`;
    l.card.set(false, dx !== 0 ? 'pointer' : 'system');
    const done = () => { o.remove(); this.live = this.live.filter((x) => x !== l); };
    if (!drawn) { done(); return; }
    o.addEventListener('transitionend', (e) => { if (e.target === o && e.propertyName === 'opacity') done(); });
    setTimeout(done, REMOVE_AFTER_MS);
  }

  private drag(l: Live): void {
    const n = l.card.outer;
    let id: number | undefined, x0 = 0, t0 = 0, dx = 0;
    n.addEventListener('pointerdown', (e) => {
      if (id !== undefined || l.closing) return; // a second finger does not take over
      id = e.pointerId; x0 = e.clientX; t0 = e.timeStamp; dx = 0;
      n.setPointerCapture(id);
      n.classList.add('snap'); // no transition while the card follows the pointer
      l.timer.pause();
    });
    n.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      dx = e.clientX - x0;
      n.style.transform = `translateX(${dampedDrag(Math.abs(dx), 0) * Math.sign(dx)}px)`;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = undefined;
      if (flickDismiss(dx, e.timeStamp - t0)) this.dismiss(l, dx || 1);
      else { n.classList.remove('snap'); n.style.transform = ''; l.timer.resume(); }
    };
    n.addEventListener('pointerup', end);
    n.addEventListener('pointercancel', end);
  }
}
