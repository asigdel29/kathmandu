import { MODES, type Mode } from '../activities/types.ts';
import { h } from './Cards.ts';
import { keymap } from '../input/keymap.ts';
import { t, type Key } from './strings.ts';
import { TooltipTiming } from './timing.ts';

export interface ModeBarOptions {
  /** Walk was pressed (an instant switch). */
  onWalk(): void;
  /** Drive was pressed: open the picker. */
  onDrive(): void;
  /** Sail was pressed: open the boat picker. */
  onSail(): void;
  /** Fly was pressed: open the flight picker. */
  onFly(): void;
}

/** Each tab's tooltip and the key that opens it. */
const TIPS: Record<Mode, { key: Key; code?: string }> = {
  walk: { key: 'tip.walk' },
  drive: { key: 'tip.drive', code: 'KeyG' },
  sail: { key: 'tip.sail', code: 'KeyB' },
  fly: { key: 'tip.fly', code: 'KeyT' },
};

/**
 * Walk / Drive / Sail / Fly, the primary control, as a paper tag of four tabs (docs/paper-spec.md, Interface motion).
 * Switching modes never animates (it is repeated all day); a pressed tab gives under the finger (scale .97, the shared
 * `.btn`). Drive, Sail and Fly each open a picker under their tab. The first tooltip waits, the next ones open at once.
 */
export class ModeBar {
  readonly root: HTMLElement;
  private buttons = new Map<Mode, HTMLButtonElement>();
  private tip = h('div', { class: 'mode-tip', role: 'tooltip', 'data-open': 'false' });
  private timing = new TooltipTiming();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private mode: Mode = 'walk';
  private opts: ModeBarOptions | undefined;
  private waiting: Mode | undefined;
  /** Called when a tab is pressed with nothing to act on it yet: the game asks again for code that failed to download. */
  onWaiting: (() => void) | undefined;

  /**
   * `opts`: what the tabs do. The bar is part of the first frame's interface, so the game makes it at once, in its core; what the
   * tabs open (the pickers, the vehicles) comes after that frame, and `bind` gives the tabs their actions then. A tab pressed
   * before that is kept and `replay`ed.
   */
  constructor(parent: HTMLElement, opts?: ModeBarOptions) {
    this.opts = opts;
    this.root = h('div', { class: 'tag modebar', id: 'modebar', role: 'toolbar', 'aria-label': t('mode.aria') });
    for (const m of MODES) {
      const b = h('button', { class: 'btn mode-btn', type: 'button', 'data-mode': m.id, 'aria-pressed': 'false' },
        h('span', { class: 'mode-en', text: m.label }), h('span', { class: 'mode-ne', lang: 'ne', text: m.labelNe }));
      if (!m.enabled) { b.setAttribute('aria-disabled', 'true'); b.dataset.disabled = 'true'; }
      b.addEventListener('click', (e) => { this.press(m.id, m.enabled); if (e.detail > 0) b.blur(); }); // a pointer press hands the keyboard back to the game
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.showTip(m.id, b); });
      b.addEventListener('pointerleave', () => this.hideTip(m.id));
      b.addEventListener('focus', () => this.showTip(m.id, b));
      b.addEventListener('blur', () => this.hideTip(m.id));
      this.buttons.set(m.id, b);
      this.root.append(b);
    }
    this.root.append(this.tip);
    parent.appendChild(this.root);
    this.setMode('walk');
  }

  /** The tabs' actions, once what they open exists. */
  bind(opts: ModeBarOptions): void { this.opts = opts; }

  /** The tab pressed before the actions were bound happens now. */
  replay(): void {
    const m = this.waiting;
    this.waiting = undefined;
    if (m) this.press(m, true);
  }

  /** The tab pressed so far with nothing to act on it, if any. */
  get pending(): Mode | undefined { return this.waiting; }

  get driveButton(): HTMLElement { return this.buttons.get('drive')!; }
  button(m: Mode): HTMLElement { return this.buttons.get(m)!; }
  get current(): Mode { return this.mode; }

  /** Instant: no transition, whatever sets it (a click, a key, the game). */
  setMode(m: Mode): void {
    if (m === this.mode && this.buttons.get(m)?.dataset.selected === 'true') return;
    this.mode = m;
    for (const [id, b] of this.buttons) { const on = id === m; b.dataset.selected = String(on); b.setAttribute('aria-pressed', String(on)); }
  }

  private press(m: Mode, enabled: boolean): void {
    if (!enabled) return;
    const o = this.opts;
    if (!o) { this.waiting = m; if (m !== 'walk') this.onWaiting?.(); return; }
    if (m === 'walk') o.onWalk();
    else if (m === 'drive') o.onDrive();
    else if (m === 'sail') o.onSail();
    else o.onFly();
  }

  private showTip(id: Mode, b: HTMLElement): void {
    clearTimeout(this.timer);
    const { delayMs, instant } = this.timing.enter(id, performance.now());
    const open = () => {
      const tip = TIPS[id];
      this.tip.textContent = t(tip.key, { k: tip.code ? keymap.capOf(tip.code) : '' });
      const bar = this.root.getBoundingClientRect(), r = b.getBoundingClientRect();
      this.tip.style.left = `${r.left - bar.left + r.width / 2}px`;
      this.tip.dataset.instant = String(instant);
      this.tip.dataset.open = 'true';
      this.timing.opened(id);
    };
    if (delayMs === 0) open(); else this.timer = setTimeout(open, delayMs);
  }

  private hideTip(id: Mode): void {
    clearTimeout(this.timer);
    this.tip.dataset.open = 'false';
    this.timing.closed(id, performance.now());
  }
}
