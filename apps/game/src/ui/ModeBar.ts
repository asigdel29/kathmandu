import { MODES, type Mode } from '../activities/types.ts';
import { el } from './dom.ts';
import { TooltipTiming } from './motion.ts';

export interface ModeBarOptions {
  /** Walk was pressed (an instant switch). */
  onWalk(): void;
  /** Drive was pressed: open the picker. */
  onDrive(source: 'pointer' | 'keyboard'): void;
}

const TIPS: Record<Mode, string> = {
  walk: 'Get out and walk',
  drive: 'Pick a vehicle and an activity (G)',
  sail: 'Arrives with the rest of the vehicles',
  fly: 'Arrives with the rest of the vehicles',
};

/**
 * Walk / Drive / Sail / Fly, the primary control. Switching modes never animates (it is repeated all day); a pressed
 * button gives under the finger (scale 0.97). Sail and Fly are shown and switched off until the vehicle roster arrives.
 * The tooltips wait before the first and then open at once.
 */
export class ModeBar {
  readonly root: HTMLElement;
  private buttons = new Map<Mode, HTMLButtonElement>();
  private tip = el('div', 'tooltip', '', { role: 'tooltip', 'data-open': 'false' });
  private timing = new TooltipTiming();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private mode: Mode = 'walk';

  constructor(parent: HTMLElement, private opts: ModeBarOptions) {
    this.root = el('div', 'paper-card', '', { id: 'modebar', role: 'toolbar', 'aria-label': 'Mode' });
    for (const m of MODES) {
      const b = el('button', 'btn mode-btn', '', { type: 'button', 'data-mode': m.id, 'aria-pressed': 'false' });
      b.append(el('span', 'mode-en', m.label), el('span', 'mode-ne', m.labelNe));
      if (!m.enabled) { b.setAttribute('aria-disabled', 'true'); b.dataset.disabled = 'true'; }
      b.addEventListener('click', () => this.press(m.id, m.enabled));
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

  get driveButton(): HTMLElement { return this.buttons.get('drive')!; }

  /** Instant: no transition, whatever sets it (a click, a key, the game). */
  setMode(m: Mode): void {
    this.mode = m;
    for (const [id, b] of this.buttons) { const on = id === m; b.dataset.selected = String(on); b.setAttribute('aria-pressed', String(on)); }
  }
  get current(): Mode { return this.mode; }

  private press(m: Mode, enabled: boolean): void {
    if (!enabled) return;
    if (m === 'walk') this.opts.onWalk();
    else if (m === 'drive') this.opts.onDrive('pointer');
  }

  private showTip(id: Mode, b: HTMLElement): void {
    clearTimeout(this.timer);
    const { delayMs, instant } = this.timing.enter(id, performance.now());
    const open = () => {
      this.tip.textContent = TIPS[id];
      const bar = this.root.getBoundingClientRect(), r = b.getBoundingClientRect();
      this.tip.style.left = `${r.left - bar.left + r.width / 2}px`;
      this.tip.style.transformOrigin = '50% 0';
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
