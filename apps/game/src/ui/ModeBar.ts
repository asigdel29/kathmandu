import { BOAT_CHOICES, MODE_KEYS, type Mode } from '../modes/modes.ts';
import { MODE_LABELS, PickerState, pickerRows, type Action, type PickerMode, type XZ } from '../modes/pickers.ts';
import { Card, h, pressable } from './Cards.ts';
import type { Trigger } from './motion.ts';

export interface ModeBarHandlers {
  /** A row was chosen (or Walk pressed). */
  onAction(action: Action): void;
  /** Where the player is, for the distances the rows print. */
  position(): XZ;
}

const NOTICE_S = 3.2;

/**
 * The mode bar: Walk, Drive, Sail, Fly as four paper tags along the bottom edge. Drive, Sail and Fly each open a small
 * picker above their tag. Switching mode is instant (nothing animates what repeats); a picker opened with its key
 * (V, B, G) is instant too, one opened with the pointer tilts on its hinge from its tag (docs/paper-spec.md, Interface
 * motion). The picker is a `Card`, so it is interruptible, scales from 0.95 and honours reduced motion.
 */
export class ModeBar {
  private readonly state = new PickerState();
  private readonly cards = new Map<PickerMode, { card: Card; body: HTMLElement; slot: HTMLElement }>();
  private readonly buttons = new Map<Mode, HTMLButtonElement>();
  private readonly notice: { card: Card; text: HTMLElement; left: number };
  private mode: Mode = 'walk';
  private rowsKey = '';

  constructor(private root: HTMLElement, private handlers: ModeBarHandlers) {
    const bar = h('div', { id: 'modebar', role: 'toolbar', 'aria-label': 'Ways to get about' });
    const noticeText = h('span', { class: 'what' });
    const noticeHinge = h('div', { class: 'tag notice', role: 'status' }, noticeText);
    this.notice = { card: new Card(h('div', { class: 'notice-wrap' }, noticeHinge), noticeHinge, 'bottom'), text: noticeText, left: 0 };
    bar.append(this.notice.card.outer);

    for (const m of ['walk', 'drive', 'sail', 'fly'] as const) {
      const slot = h('div', { class: 'slot' });
      const btn = h('button', { class: 'btn mode', type: 'button', 'data-mode': m, 'aria-pressed': 'false' }, h('span', { text: MODE_LABELS[m] }), m === 'walk' ? null : h('kbd', { class: 'key', text: MODE_KEYS[m].cap }));
      if (m !== 'walk') { btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false'); }
      slot.append(btn);
      this.buttons.set(m, btn);
      if (m === 'walk') pressable(btn, () => { this.closeAll('pointer'); this.handlers.onAction({ kind: 'walk' }); });
      else {
        const body = h('div', { class: 'rows' });
        const hinge = h('div', { class: 'sheet front picker-sheet' }, h('span', { class: 'hole' }), body);
        const outer = h('div', { class: `picker picker-${m}`, role: 'menu', 'aria-label': MODE_LABELS[m] }, hinge);
        const card = new Card(outer, hinge, 'bottom');
        slot.append(outer);
        this.cards.set(m, { card, body, slot });
        pressable(btn, () => this.toggle(m, 'pointer'));
      }
      bar.append(slot);
    }
    root.append(bar);
    const walk = this.buttons.get('walk')!; walk.classList.add('on'); walk.setAttribute('aria-pressed', 'true');
    // Escape closes an open picker before it pauses the game; a press anywhere else on the page closes it too.
    addEventListener('keydown', (e: KeyboardEvent) => {
      if (this.state.open && e.code === 'Escape') { this.closeAll('key'); e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true });
    addEventListener('pointerdown', (e) => { if (this.state.open && !(e.target instanceof Node && bar.contains(e.target))) this.closeAll('pointer'); }, { capture: true });
  }

  get open(): PickerMode | null { return this.state.open; }

  /** Highlight the active mode: instant. */
  setMode(m: Mode): void {
    if (m === this.mode) return;
    this.mode = m;
    for (const [k, b] of this.buttons) { const on = k === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }

  /** Open or close one picker; `via` is how the player asked (a key is instant, a press tilts). */
  toggle(mode: PickerMode, via: 'key' | 'pointer'): void {
    const before = this.state.open;
    const ch = this.state.toggle(mode, via);
    this.apply(before, ch.open, via === 'key' ? 'key' : 'pointer');
  }

  closeAll(via: 'key' | 'pointer' = 'key'): void {
    const before = this.state.open;
    const ch = this.state.close(via);
    if (ch.changed) this.apply(before, null, via);
  }

  private apply(before: PickerMode | null, now: PickerMode | null, trigger: Trigger): void {
    if (before && before !== now) this.cards.get(before)!.card.set(false, trigger);
    for (const [m, b] of this.buttons) if (m !== 'walk') b.setAttribute('aria-expanded', String(m === now));
    if (now) { this.fill(now); this.cards.get(now)!.card.set(true, trigger); }
  }

  private fill(mode: PickerMode): void {
    const { body } = this.cards.get(mode)!;
    const rows = pickerRows(mode, this.handlers.position(), this.state.boat);
    body.textContent = '';
    if (mode === 'sail') {
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Boat' });
      for (const c of BOAT_CHOICES) {
        const b = h('button', { class: `btn seg-btn${c.kind === this.state.boat ? ' on' : ''}`, type: 'button', 'aria-pressed': String(c.kind === this.state.boat) }, h('span', { text: c.label }));
        pressable(b, () => { this.state.setBoat(c.kind); this.fill('sail'); });
        seg.append(b);
      }
      body.append(seg);
    }
    rows.forEach((r, i) => {
      const row = h('button', { class: 'row', type: 'button', role: 'menuitem' }, i < 9 ? h('kbd', { class: 'key', text: String(i + 1) }) : h('span'), h('span', { class: 'name', text: r.label }), h('span', { class: 'sub', text: r.sub }));
      pressable(row, () => { this.closeAll('pointer'); this.handlers.onAction(r.action); });
      body.append(row);
    });
    this.rowsKey = `${mode}|${this.state.boat}`;
  }

  /** The digit key 1-9 chose a row of the open picker. Returns whether one was chosen. */
  choose(index: number): boolean {
    const mode = this.state.open;
    if (!mode) return false;
    const r = pickerRows(mode, this.handlers.position(), this.state.boat)[index];
    if (!r) return false;
    this.closeAll('key');
    this.handlers.onAction(r.action);
    return true;
  }

  /** A short line above the bar ("No water here"), instant on its own timer; call once a frame with the frame's time. */
  say(text: string): void {
    this.notice.text.textContent = text;
    this.notice.left = NOTICE_S;
    this.notice.card.set(true, 'key');
  }

  update(dt: number): void {
    if (this.notice.left > 0) {
      this.notice.left -= dt;
      if (this.notice.left <= 0) this.notice.card.set(false, 'key');
    }
  }

  get rows(): string { return this.rowsKey; }
}
