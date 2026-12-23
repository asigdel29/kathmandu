import { ACTIVITIES, VEHICLE_CHOICES } from '../activities/types.ts';
import { Card, h } from './Cards.ts';
import type { Trigger } from './motion.ts';
import { PickerModel, type DriveChoice, type DriveStart } from './pickerModel.ts';
import { keymap } from '../input/keymap.ts';
import { heading } from './parts.ts';
import { t, type Key } from './strings.late.ts';

export interface DrivePickerOptions {
  /** "Start driving" was pressed with this choice. */
  onStart(choice: DriveChoice): void;
  onOpenChange?(open: boolean): void;
}

/**
 * The Drive picker: a card of paper sheets that opens from the Drive tab with the vehicle (taxi, motorbike, Sajha bus,
 * microbus, Safa tempo, truck), the activity (Free drive, Bus route, Taxi fares, Momo delivery, Ride share), where to
 * start (here, or the point "Drive here" took from the map) and "Start driving". A pointer opens it with the 200 ms hinge
 * tilt from the trigger (scaled from 0.95, origin at the Drive tab); the G key opens and closes it in 0 ms.
 */
export class DrivePicker {
  readonly card: Card;
  readonly model = new PickerModel();
  private vehicleBtns = new Map<string, HTMLButtonElement>();
  private activityBtns = new Map<string, HTMLButtonElement>();
  private startLine = h('div', { class: 'pk-start' });
  private hintLine = h('div', { class: 'pk-hint' });
  private go = h('button', { class: 'btn primary pk-go', type: 'button' }, h('span', { text: t('dp.go') }), h('kbd', { class: 'key', text: '↵' }));

  constructor(parent: HTMLElement, private trigger: () => HTMLElement, private opts: DrivePickerOptions) {
    const veh = h('div', { class: 'pk-grid' });
    for (const v of VEHICLE_CHOICES) {
      const b = h('button', { class: 'btn pk-vehicle', type: 'button', 'data-vehicle': v.type }, h('span', { text: t(`veh.${v.type}` as Key) }));
      b.addEventListener('click', () => { this.model.pickVehicle(v.type); this.sync(); });
      this.vehicleBtns.set(v.type, b); veh.append(b);
    }
    const acts = h('div', { class: 'pk-list' });
    for (const a of ACTIVITIES) {
      const b = h('button', { class: 'btn pk-activity', type: 'button', 'data-activity': a.id }, h('span', { class: 'pk-act-label', text: t(`act.${a.id}`) }), h('span', { class: 'pk-act-blurb', text: t(`act.${a.id}.blurb`) }));
      b.addEventListener('click', () => { this.model.pickActivity(a.id); this.sync(); });
      this.activityBtns.set(a.id, b); acts.append(b);
    }
    // a touch screen has no Esc
    const close = h('button', { class: 'btn touch-only pk-close', type: 'button' }, h('span', { text: t('set.close') }));
    close.addEventListener('click', () => this.close('pointer'));
    const sheet = (cls: string) => h('div', { class: `sheet ${cls}` });
    const front = h('div', { class: 'sheet front' }, h('span', { class: 'hole' }),
      heading('चलाउनु', 'Drive'),
      this.startLine, h('div', { class: 'pk-label latin', text: t('dp.vehicle') }), veh, h('div', { class: 'pk-label latin', text: t('dp.activity') }), acts, this.hintLine,
      h('div', { class: 'foot pk-foot' }, this.go, close, h('span', { class: 'pk-keys', text: t('dp.keys', { k: keymap.capOf('KeyG') }) })));
    const hinge = h('div', { class: 'stack drivepick' }, sheet('back2'), sheet('back1'), front);
    this.card = new Card(h('div', { id: 'drive-picker', class: 'drive-wrap', role: 'dialog', 'aria-label': t('dp.aria') }, hinge), hinge, 'top');
    parent.appendChild(this.card.outer);

    this.go.addEventListener('click', (e) => { const c = this.model.choice(); this.close(e.detail > 0 ? 'pointer' : 'key'); this.opts.onStart(c); });
    addEventListener('keydown', (e: KeyboardEvent) => {
      if (!this.card.isOpen) return;
      if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close('key'); }
      else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); const c = this.model.choice(); this.close('key'); this.opts.onStart(c); }
    }, true);
    addEventListener('pointerdown', (e: PointerEvent) => {
      if (!this.card.isOpen) return;
      const t = e.target as Node;
      if (!this.card.outer.contains(t) && !this.trigger().contains(t)) this.close('pointer');
    });
    this.sync();
  }

  get isOpen(): boolean { return this.card.isOpen; }

  setStart(start: DriveStart | undefined): void { this.model.setStart(start); this.sync(); }

  open(via: Trigger): void {
    if (this.card.isOpen) return;
    // A popover scales from its trigger: its origin is the Drive tab's centre, in the card's own box.
    const t = this.trigger().getBoundingClientRect(), o = this.card.outer.getBoundingClientRect();
    this.card.outer.style.transformOrigin = `${Math.round(t.left + t.width / 2 - o.left)}px ${Math.round(t.top + t.height / 2 - o.top)}px`;
    this.card.set(true, via);
    this.opts.onOpenChange?.(true);
  }

  close(via: Trigger): void {
    if (!this.card.isOpen) return;
    this.card.set(false, via);
    this.opts.onOpenChange?.(false);
  }

  toggle(via: Trigger): void { if (this.card.isOpen) this.close(via); else this.open(via); }

  private sync(): void {
    const m = this.model;
    for (const [id, b] of this.vehicleBtns) { b.dataset.selected = String(id === m.vehicle); b.dataset.suits = String(m.suits(m.activity, id as never)); b.setAttribute('aria-pressed', String(id === m.vehicle)); }
    for (const [id, b] of this.activityBtns) { b.dataset.selected = String(id === m.activity); b.setAttribute('aria-pressed', String(id === m.activity)); }
    this.startLine.textContent = m.start ? t('dp.startAt', { place: m.start.label ?? t('dp.mapPin') }) : t('dp.startHere');
    this.startLine.dataset.pinned = String(!!m.start);
    this.hintLine.textContent = m.hint() ?? '';
  }
}
