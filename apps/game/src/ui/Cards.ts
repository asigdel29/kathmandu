/** Small DOM helpers and the card primitive the HUD and the menus share. */
import { motionFor, type Trigger } from './motion.ts';

type Child = Node | string | undefined | null | false;

/** Creates an element with attributes and children; `class` and `text` are shortcuts, `html` sets trusted markup (our own icons). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | undefined> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k === 'html') el.innerHTML = v; else el.setAttribute(k, v);
  }
  for (const c of kids) if (c) el.append(c);
  return el;
}

/** Interface motion is off: the player turned it off in the settings (`data-ui-motion`), or else the system asks for reduced motion. */
export function reducedMotion(): boolean {
  const set = typeof document === 'undefined' ? undefined : document.documentElement.dataset.uiMotion;
  if (set) return set === 'off';
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * A paper card that opens and closes by CSS transition (interruptible: a second call mid-move retargets from where
 * the card is). `outer` fades and scales from 0.95; `hinge` (inside it) is the sheet turning about its crease.
 * Who triggers it decides the motion (motion.ts): keys are instant, pointer presses tilt a few degrees, first-time
 * moments rise on a spring. Closed cards are inert and invisible.
 */
export class Card {
  private open_ = false;

  constructor(readonly outer: HTMLElement, readonly hinge: HTMLElement, hingeAt: 'top' | 'bottom' = 'top') {
    outer.classList.add('card');
    hinge.classList.add('hinge');
    outer.dataset.open = 'false';
    outer.dataset.hinge = hingeAt;
    outer.inert = true;
    outer.setAttribute('aria-hidden', 'true');
  }

  get isOpen(): boolean { return this.open_; }

  set(open: boolean, trigger: Trigger = 'key'): void {
    if (open === this.open_) return;
    this.open_ = open;
    const m = motionFor(trigger, reducedMotion());
    const o = this.outer;
    // Opening: lay the closed pose for this kind of motion down without a transition (`snap`), so the card opens from
    // that pose rather than from wherever the previous kind left its hinge.
    if (open) o.classList.add('snap');
    o.dataset.motion = m.kind;
    o.style.setProperty('--in', `${m.enterMs}ms`);
    o.style.setProperty('--out', `${m.exitMs}ms`);
    void o.offsetWidth;
    if (open) { o.classList.remove('snap'); void o.offsetWidth; }
    o.dataset.open = String(open);
    o.inert = !open;
    o.setAttribute('aria-hidden', String(!open));
  }
}

/** A pressable that gives the keyboard back to the game after a pointer press (Space would otherwise press it again). */
export function pressable(el: HTMLElement, onPress: () => void): void {
  el.addEventListener('click', (e) => {
    onPress();
    if (e.detail > 0) el.blur(); // detail 0 = a keyboard activation: keep the focus ring
  });
}
