import type { Toast } from '../activities/types.ts';
import { el, flush } from './dom.ts';
import { DURATION_MS, flickDismiss, dampedDrag, PausableTimer } from './motion.ts';

const SHOWN_MS = 2800;
const NARRATIVE_MS = 3400;
const MAX_VISIBLE = 3;

interface Live { toast: Toast; node: HTMLElement; timer: PausableTimer; closing: boolean }

/**
 * One toast system, mounted once and fed from anywhere (`toaster.show(...)`). Each toast enters from scale(0.95) and
 * opacity 0 with a transition (so a burst of them retargets instead of restarting), leaves faster than it came, and goes
 * on a flick (more than 0.11 px/ms) or a drag past 80 px with the pointer captured and extra touches ignored. Timers take
 * their time from `tick()` and so stand still while the page is hidden. The first narrative toast of each kind (a "Fare
 * paid") takes the paper rise once; after that it is a plain toast.
 */
export class Toaster {
  readonly root: HTMLElement;
  private live: Live[] = [];
  private risen = new Set<string>();

  constructor(parent: HTMLElement) {
    this.root = el('div', '', '', { id: 'toasts', 'aria-live': 'polite' });
    parent.appendChild(this.root);
  }

  get count(): number { return this.live.filter((l) => !l.closing).length; }

  show(t: Toast): void {
    const node = el('div', 'toast paper-card', '', { role: 'status', 'data-tone': t.tone });
    node.append(el('div', 'toast-text', t.text));
    if (t.detail) node.append(el('div', 'toast-detail', t.detail));
    const rise = t.tone === 'narrative' && !this.risen.has(t.text);
    if (rise) { this.risen.add(t.text); node.dataset.rise = 'true'; }
    this.root.appendChild(node);
    flush(node);
    node.classList.add('in');
    const live: Live = { toast: t, node, timer: new PausableTimer(t.tone === 'narrative' ? NARRATIVE_MS : SHOWN_MS, () => this.dismiss(live, 0)), closing: false };
    this.live.push(live);
    this.drag(live);
    // the oldest leave when too many are up
    const open = this.live.filter((l) => !l.closing);
    for (const l of open.slice(0, Math.max(0, open.length - MAX_VISIBLE))) this.dismiss(l, 0);
  }

  /** The page's clock: ms since the last call, 0 while the page is hidden. */
  tick(dtMs: number): void { for (const l of [...this.live]) l.timer.tick(dtMs); }

  pause(): void { for (const l of this.live) l.timer.pause(); }
  resume(): void { for (const l of this.live) l.timer.resume(); }

  private dismiss(l: Live, dx: number): void {
    if (l.closing) return;
    l.closing = true;
    l.timer.cancel();
    l.node.classList.remove('in');
    l.node.classList.add('out');
    if (dx !== 0) l.node.style.transform = `translateX(${Math.sign(dx) * 120}%)`;
    const done = () => { l.node.remove(); this.live = this.live.filter((x) => x !== l); };
    l.node.addEventListener('transitionend', (e) => { if (e.target === l.node && e.propertyName === 'opacity') done(); });
    // a hidden tab never ends a transition: the node goes anyway
    setTimeout(done, DURATION_MS.toast * 6);
  }

  private drag(l: Live): void {
    const n = l.node;
    let id: number | undefined, x0 = 0, t0 = 0, dx = 0;
    n.addEventListener('pointerdown', (e) => {
      if (id !== undefined) return; // a second finger does not take over
      id = e.pointerId; x0 = e.clientX; t0 = e.timeStamp; dx = 0;
      n.setPointerCapture(id);
      n.dataset.dragging = 'true';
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
      delete n.dataset.dragging;
      if (flickDismiss(dx, e.timeStamp - t0)) this.dismiss(l, dx);
      else { n.style.transform = ''; l.timer.resume(); }
    };
    n.addEventListener('pointerup', end);
    n.addEventListener('pointercancel', end);
  }
}
