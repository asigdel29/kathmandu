import { ACTIVITIES, VEHICLE_CHOICES } from '../activities/types.ts';
import { el, flush } from './dom.ts';
import { PickerModel, type DriveChoice, type DriveStart } from './pickerModel.ts';

export interface DrivePickerOptions {
  /** "Start driving" was pressed with this choice. */
  onStart(choice: DriveChoice): void;
  onOpenChange?(open: boolean): void;
}

/**
 * The Drive picker: a popover from the Drive button with the vehicle (taxi, motorbike, Sajha bus, microbus, Safa tempo,
 * truck), the activity (Free drive, Bus route, Taxi fares, Momo delivery, Ride share), where to start (here, or the point
 * "Drive here" took from the map) and "Start driving". Opened with a pointer it scales in from its trigger (200 ms, ease-out,
 * from scale 0.95); opened with the key it appears at once.
 */
export class DrivePicker {
  readonly root: HTMLElement;
  readonly model = new PickerModel();
  private isOpenFlag = false;
  private vehicleBtns = new Map<string, HTMLButtonElement>();
  private activityBtns = new Map<string, HTMLButtonElement>();
  private startLine = el('div', 'pk-start');
  private hintLine = el('div', 'pk-hint');
  private go = el('button', 'btn primary pk-go', 'Start driving', { type: 'button' });

  constructor(parent: HTMLElement, private trigger: () => HTMLElement, private opts: DrivePickerOptions) {
    this.root = el('div', 'paper-card popover', '', { id: 'drive-picker', role: 'dialog', 'aria-label': 'Drive', 'data-open': 'false', 'aria-hidden': 'true' });
    this.root.append(el('div', 'pk-title', 'Drive'), this.startLine);

    const veh = el('div', 'pk-grid');
    for (const v of VEHICLE_CHOICES) {
      const b = el('button', 'btn pk-vehicle', v.label, { type: 'button', 'data-vehicle': v.type });
      b.addEventListener('click', () => { this.model.pickVehicle(v.type); this.sync(); });
      this.vehicleBtns.set(v.type, b); veh.append(b);
    }
    this.root.append(el('div', 'pk-label', 'Vehicle'), veh);

    const acts = el('div', 'pk-list');
    ACTIVITIES.forEach((a, i) => {
      const b = el('button', 'btn pk-activity', '', { type: 'button', 'data-activity': a.id });
      b.style.setProperty('--i', String(i));
      b.append(el('span', 'pk-act-label', a.label), el('span', 'pk-act-blurb', a.blurb));
      b.addEventListener('click', () => { this.model.pickActivity(a.id); this.sync(); });
      this.activityBtns.set(a.id, b); acts.append(b);
    });
    this.root.append(el('div', 'pk-label', 'Activity'), acts, this.hintLine);

    const foot = el('div', 'pk-foot');
    this.go.addEventListener('click', () => { const c = this.model.choice(); this.close('pointer'); this.opts.onStart(c); });
    foot.append(this.go, el('span', 'pk-keys', 'G opens · Esc closes'));
    this.root.append(foot);
    parent.appendChild(this.root);

    addEventListener('keydown', (e: KeyboardEvent) => { if (this.isOpenFlag && e.code === 'Escape') { e.preventDefault(); this.close('keyboard'); } });
    addEventListener('pointerdown', (e: PointerEvent) => {
      if (!this.isOpenFlag) return;
      const t = e.target as Node;
      if (!this.root.contains(t) && !this.trigger().contains(t)) this.close('pointer');
    });
    this.sync();
  }

  get isOpen(): boolean { return this.isOpenFlag; }

  setStart(start: DriveStart | undefined): void { this.model.setStart(start); this.sync(); }

  open(source: 'pointer' | 'keyboard'): void {
    if (this.isOpenFlag) return;
    this.isOpenFlag = true;
    this.root.dataset.instant = String(source === 'keyboard');
    this.root.dataset.stagger = String(source === 'pointer');
    // scale from the trigger: its centre, in the picker's own box
    const t = this.trigger().getBoundingClientRect(), r = this.root.getBoundingClientRect();
    this.root.style.transformOrigin = `${Math.round(t.left + t.width / 2 - r.left)}px ${Math.round(t.top + t.height / 2 - r.top)}px`;
    flush(this.root);
    this.root.dataset.open = 'true'; this.root.setAttribute('aria-hidden', 'false');
    this.opts.onOpenChange?.(true);
  }

  close(source: 'pointer' | 'keyboard'): void {
    if (!this.isOpenFlag) return;
    this.isOpenFlag = false;
    this.root.dataset.instant = String(source === 'keyboard');
    this.root.dataset.open = 'false'; this.root.setAttribute('aria-hidden', 'true');
    this.opts.onOpenChange?.(false);
  }

  toggle(source: 'pointer' | 'keyboard'): void { if (this.isOpenFlag) this.close(source); else this.open(source); }

  private sync(): void {
    const m = this.model;
    for (const [id, b] of this.vehicleBtns) { b.dataset.selected = String(id === m.vehicle); b.dataset.suits = String(m.suits(m.activity, id as never)); b.setAttribute('aria-pressed', String(id === m.vehicle)); }
    for (const [id, b] of this.activityBtns) { b.dataset.selected = String(id === m.activity); b.setAttribute('aria-pressed', String(id === m.activity)); }
    this.startLine.textContent = m.start ? `Start: ${m.start.label ?? 'the map pin'}` : 'Start: where you are';
    this.startLine.dataset.pinned = String(!!m.start);
    this.hintLine.textContent = m.hint() ?? '';
  }
}
