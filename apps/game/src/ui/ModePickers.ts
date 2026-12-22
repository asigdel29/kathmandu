import { BOAT_CHOICES } from '../modes/modes.ts';
import { PickerState, pickerRows, type Action, type PickerMode, type XZ } from '../modes/pickers.ts';
import { Card, h, pressable } from './Cards.ts';
import type { Trigger } from './motion.ts';
import { lang, t, type Key, type Vars } from './strings.late.ts';

export interface ModePickersOptions {
  /** The mode-bar tab a picker opens from (a popover scales from its trigger). */
  trigger(mode: PickerMode): HTMLElement;
  /** A row was chosen. */
  onAction(action: Action): void;
  /** Where the player is, for the distances the rows print. */
  position(): XZ;
  /** A picker opened (true) or the last one closed (false): the pointer goes back to the interface while one is open. */
  onOpenChange?(open: boolean): void;
}

const NOTICE_S = 3.2;
const TITLES: Record<PickerMode, { latin: string; dev: string }> = {
  sail: { latin: 'Sail', dev: 'डुङ्गा' },
  fly: { latin: 'Fly', dev: 'उड्नु' },
};

/**
 * The Sail and Fly pickers (Drive's, with its activities, is `DrivePicker`): a small paper card under the mode-bar tab,
 * each row a launch with its distance. Sail also has a Dunga / Pedal boat switch. A picker opened with the pointer tilts
 * on its hinge from its tab, one opened with its key (B, T) is instant; at most one is open. Each is a `Card`, so it is
 * interruptible, scales from 0.95 and honours reduced motion. `say` shows a short line ("No water here") as a tag.
 */
export class ModePickers {
  private readonly state = new PickerState();
  private readonly cards = new Map<PickerMode, { card: Card; body: HTMLElement }>();
  private readonly notice: { card: Card; text: HTMLElement; left: number };
  private rowsKey = '';

  constructor(parent: HTMLElement, private o: ModePickersOptions) {
    for (const m of ['sail', 'fly'] as const) {
      const body = h('div', { class: 'rows' });
      const hinge = h('div', { class: 'sheet front picker-sheet' }, h('span', { class: 'hole' }),
        h('h2', {}, h('span', { class: 'dev', lang: 'ne', text: TITLES[m].dev }), h('span', { class: 'latin', text: TITLES[m].latin })), body);
      const outer = h('div', { class: `picker picker-${m}`, role: 'menu', 'aria-label': lang() === 'ne' ? TITLES[m].dev : TITLES[m].latin }, hinge);
      const card = new Card(outer, hinge, 'top');
      parent.append(outer);
      this.cards.set(m, { card, body });
    }
    const noticeText = h('span', { class: 'what' });
    const noticeHinge = h('div', { class: 'tag notice', role: 'status' }, noticeText);
    const noticeOuter = h('div', { class: 'notice-wrap' }, noticeHinge);
    this.notice = { card: new Card(noticeOuter, noticeHinge, 'bottom'), text: noticeText, left: 0 };
    parent.append(noticeOuter);

    // Escape closes an open picker before it pauses the game; a press anywhere else on the page closes it too.
    addEventListener('keydown', (e: KeyboardEvent) => {
      if (this.state.open && e.code === 'Escape') { this.closeAll('key'); e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true });
    addEventListener('pointerdown', (e) => {
      const t = e.target;
      if (!this.state.open || !(t instanceof Node)) return;
      if ([...this.cards.values()].some((c) => c.card.outer.contains(t)) || document.getElementById('modebar')?.contains(t)) return;
      this.closeAll('pointer');
    }, { capture: true });
  }

  get open(): PickerMode | null { return this.state.open; }
  /** Which rows are printed (mode and boat), for the tests and the capture hook. */
  get rows(): string { return this.rowsKey; }

  /** Open or close one picker; `via` is how the player asked (a key is instant, a press tilts). */
  toggle(mode: PickerMode, via: 'key' | 'pointer'): void {
    const before = this.state.open;
    const ch = this.state.toggle(mode, via);
    this.apply(before, ch.open, via);
  }

  closeAll(via: 'key' | 'pointer' = 'key'): void {
    const before = this.state.open;
    const ch = this.state.close(via);
    if (ch.changed) this.apply(before, null, via);
  }

  private apply(before: PickerMode | null, now: PickerMode | null, trigger: Trigger): void {
    if (before && before !== now) this.cards.get(before)!.card.set(false, trigger);
    if (now) {
      this.fill(now);
      const { card } = this.cards.get(now)!;
      // A popover scales from its trigger: the origin is the tab's centre, in the card's own box.
      const t = this.o.trigger(now).getBoundingClientRect(), r = card.outer.getBoundingClientRect();
      card.outer.style.transformOrigin = `${Math.round(t.left + t.width / 2 - r.left)}px ${Math.round(t.top + t.height / 2 - r.top)}px`;
      card.set(true, trigger);
    }
    if ((before === null) !== (now === null)) this.o.onOpenChange?.(now !== null);
  }

  private fill(mode: PickerMode): void {
    const { body } = this.cards.get(mode)!;
    const rows = pickerRows(mode, this.o.position(), this.state.boat);
    body.textContent = '';
    if (mode === 'sail') {
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': t('pk.boat') });
      for (const c of BOAT_CHOICES) {
        const b = h('button', { class: `btn seg-btn${c.kind === this.state.boat ? ' on' : ''}`, type: 'button', 'aria-pressed': String(c.kind === this.state.boat) }, h('span', { text: t(`boat.${c.kind}`) }));
        pressable(b, () => { this.state.setBoat(c.kind); this.fill('sail'); });
        seg.append(b);
      }
      body.append(seg);
    }
    rows.forEach((r, i) => {
      const row = h('button', { class: 'row', type: 'button', role: 'menuitem' }, i < 9 ? h('kbd', { class: 'key', text: String(i + 1) }) : h('span'), h('span', { class: 'name', text: r.label }), h('span', { class: 'sub', text: r.sub }));
      pressable(row, () => { this.closeAll('pointer'); this.o.onAction(r.action); });
      body.append(row);
    });
    this.rowsKey = `${mode}|${this.state.boat}`;
  }

  /** The digit key 1-9 chose a row of the open picker. Returns whether one was chosen. */
  choose(index: number): boolean {
    const mode = this.state.open;
    if (!mode) return false;
    const r = pickerRows(mode, this.o.position(), this.state.boat)[index];
    if (!r) return false;
    this.closeAll('key');
    this.o.onAction(r.action);
    return true;
  }

  /** A short line ("No water here"), instant, on its own timer; `update` is called once a frame with the frame's time. */
  say(key: Key, vars?: Vars): void {
    this.notice.text.textContent = t(key, vars);
    this.notice.left = NOTICE_S;
    this.notice.card.set(true, 'key');
  }

  update(dt: number): void {
    if (this.notice.left > 0) {
      this.notice.left -= dt;
      if (this.notice.left <= 0) this.notice.card.set(false, 'key');
    }
  }
}
