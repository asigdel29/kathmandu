/**
 * The two-thumb touch layout: a stick under the left thumb (walk, steer), a drag anywhere else for the camera, and the
 * buttons the moment needs under the right thumb (enter or leave, forward and brake, horn, jump, and the mode buttons).
 *
 * The handlers write state and nothing else: no layout is read (the stick's centre is where the thumb landed) and no style
 * is written. `sync` runs once a frame, before the game reads its input, and writes to the page only what changed. A button
 * is a key: it sends the key events the keyboard sends, so it takes the same path into the game.
 */
import { latency } from '../perf/latency.ts';
import { h } from '../ui/Cards.ts';
import type { KeyEmit } from './KeyLatch.ts';
import { RUN_AT } from './padMap.ts';
import { newStickValue, stickFromDrag, TOUCH_STICK_RADIUS_PX } from './virtualStick.ts';

/** What the player is doing, as the touch layout needs it: the map camera, on foot, or one of the rides. */
export type ControlsMode = 'explore' | 'walk' | 'drive' | 'sail' | 'fly';

/** The moment the controls are in: it decides which buttons show and whether the sticks are analog or keys. */
export interface ControlsContext {
  mode: ControlsMode;
  /** On foot beside a vehicle that can be entered. */
  canEnter: boolean;
  /**
   * For haptics: the driven vehicle's signed speed (m/s, undefined on foot), which vehicle it is, the fares paid, and the
   * vertical speed of the walker or of the vehicle (m/s, up positive).
   */
  speed?: number | undefined;
  ride?: unknown;
  paid?: number | undefined;
  vy?: number | undefined;
}

/** How far the camera turns for a finger's drag, in mouse pixels per CSS pixel: a thumb has less room than a mouse. */
export const TOUCH_LOOK_SCALE = 2.5;

/** What the enter-or-leave button offers. */
type Door = 'none' | 'enter' | 'exit';

/** A button of the layout: the key it holds and its accessible name. */
interface ButtonSpec { cls: string; code: string; text: string; label: string }

const BUTTONS: readonly ButtonSpec[] = [
  { cls: 'touch-view', code: 'KeyV', text: 'Explore', label: 'Walk here, or back to the map camera' },
  { cls: 'touch-pick', code: 'KeyG', text: 'Drive', label: 'Pick a vehicle' },
  { cls: 'touch-horn', code: 'KeyH', text: 'Horn', label: 'Horn' },
  { cls: 'touch-jump', code: 'Space', text: 'Jump', label: 'Jump, or flap harder' },
  { cls: 'touch-door', code: 'KeyE', text: 'Enter', label: 'Enter or leave the vehicle' },
  { cls: 'touch-brake', code: 'KeyS', text: '\u25BC', label: 'Brake, then reverse' },
  { cls: 'touch-go', code: 'KeyW', text: '\u25B2', label: 'Forward' },
];

export class TouchControls {
  /** The layer every part of the layout sits in; removed with `dispose`. */
  readonly root: HTMLElement;
  /** What the stick reads now (zero at rest). The game's analog input takes it at the start of the frame. */
  readonly stick = newStickValue();
  /** Whether the stick is pushed far enough to run. */
  get running(): boolean { return this.mode === 'walk' && this.stick.magnitude >= RUN_AT; }

  private readonly base = h('div', { class: 'touch-stick' });
  private readonly knob = h('div', { class: 'touch-knob' });
  private readonly viewLabel = h('span', { text: 'Explore' });
  private readonly doorLabel = h('span', { text: 'Enter' });
  /** The pointer on the stick and where it went down, CSS pixels; -1 with no thumb on it. */
  private stickPointer = -1;
  private originX = 0;
  private originY = 0;
  /** The pointer that turns the camera and where it last was; -1 with none. */
  private lookPointer = -1;
  private lookX = 0;
  private lookY = 0;
  /** The stick moved since the page last showed it. */
  private stickDirty = false;
  /** The key each pressed button holds, by pointer: let go when the pointer lifts or the button leaves the layout. */
  private readonly held = new Map<number, string>();
  private mode: ControlsMode | undefined;
  private door: Door | undefined;
  private stickShown = false;

  /**
   * `look`: the camera's turn for this frame, in mouse pixels (the game's `Input.lookDelta`); a drag adds to it as the mouse
   * does. `emit` sends a key event to the page.
   */
  constructor(parent: HTMLElement, private readonly look: { x: number; y: number }, private readonly emit: KeyEmit) {
    const lookZone = h('div', { class: 'touch-look' });
    const stickZone = h('div', { class: 'touch-stick-zone' }, h('div', { class: 'touch-stick-hint' }));
    this.base.append(this.knob);
    const buttons = new Map<string, HTMLButtonElement>();
    for (const spec of BUTTONS) buttons.set(spec.cls, this.button(spec));
    const pads = h('div', { class: 'touch-pads' },
      h('div', { class: 'touch-row' }, buttons.get('touch-view'), buttons.get('touch-pick')),
      h('div', { class: 'touch-row' }, buttons.get('touch-horn'), buttons.get('touch-jump'), buttons.get('touch-door')),
      h('div', { class: 'touch-row' }, buttons.get('touch-brake'), buttons.get('touch-go')));
    this.root = h('div', { id: 'touch' }, lookZone, stickZone, this.base, pads);
    this.listen(stickZone, (e) => this.stickDown(e), (e) => this.stickMove(e), (e) => this.stickUp(e));
    this.listen(lookZone, (e) => this.lookDown(e), (e) => this.lookMove(e), (e) => this.lookUp(e));
    // a long press must not open the browser's menu over the game: the one listener here that cancels its event
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    parent.append(this.root);
    document.addEventListener('click', this.tapKey);
    // a finger can leave without an end: the window loses focus, or the phone turns and the control moves from under it
    window.addEventListener('blur', this.letGo);
    this.turned.addEventListener('change', this.letGo);
  }

  private readonly turned = matchMedia('(orientation: portrait)');
  private readonly letGo = (): void => { this.release(); };

  /** A part of the page that stands for a key (`data-tap-key`: the minimap, the missions tag, a close button): a tap presses it once. */
  private readonly tapKey = (e: Event): void => {
    const code = (e.target as Element).closest<HTMLElement>('[data-tap-key]')?.dataset.tapKey;
    if (!code) return;
    this.emit('keydown', code);
    this.emit('keyup', code);
  };

  /** Take the layout off the page (the device has a fine pointer now) and let go of what it held. */
  dispose(): void {
    document.removeEventListener('click', this.tapKey);
    window.removeEventListener('blur', this.letGo);
    this.turned.removeEventListener('change', this.letGo);
    this.release();
    this.root.remove();
  }

  /** One paper button that holds a key while a finger is on it. */
  private button(spec: ButtonSpec): HTMLButtonElement {
    const label = spec.cls === 'touch-view' ? this.viewLabel : spec.cls === 'touch-door' ? this.doorLabel : h('span', { text: spec.text });
    const el = h('button', { class: `btn touch-btn ${spec.cls}`, type: 'button', 'aria-label': spec.label }, label);
    const up = (e: PointerEvent): void => {
      const code = this.held.get(e.pointerId);
      if (code === undefined) return;
      this.held.delete(e.pointerId);
      this.emit('keyup', code);
    };
    el.addEventListener('pointerdown', (e) => {
      if (this.held.has(e.pointerId)) return;
      el.setPointerCapture(e.pointerId);
      this.held.set(e.pointerId, spec.code);
      this.emit('keydown', spec.code);
    }, { passive: true });
    el.addEventListener('pointerup', up, { passive: true });
    el.addEventListener('pointercancel', up, { passive: true });
    return el;
  }

  /** The pointer listeners of a zone, all passive: they cancel nothing (the zone's `touch-action` keeps the page still). */
  private listen(zone: HTMLElement, down: (e: PointerEvent) => void, move: (e: PointerEvent) => void, up: (e: PointerEvent) => void): void {
    zone.addEventListener('pointerdown', (e) => { zone.setPointerCapture(e.pointerId); down(e); }, { passive: true });
    zone.addEventListener('pointermove', move, { passive: true });
    zone.addEventListener('pointerup', up, { passive: true });
    zone.addEventListener('pointercancel', up, { passive: true });
  }

  private stickDown(e: PointerEvent): void {
    if (this.stickPointer !== -1) return;
    this.stickPointer = e.pointerId;
    this.originX = e.clientX;
    this.originY = e.clientY;
    stickFromDrag(0, 0, TOUCH_STICK_RADIUS_PX, undefined, this.stick);
    this.stickDirty = true;
  }

  private stickMove(e: PointerEvent): void {
    if (e.pointerId !== this.stickPointer) return;
    const t0 = performance.now();
    stickFromDrag(e.clientX - this.originX, e.clientY - this.originY, TOUCH_STICK_RADIUS_PX, undefined, this.stick);
    this.stickDirty = true;
    latency.input('drag', e.timeStamp, t0); // held to the same budget as a mouse drag
  }

  private stickUp(e: PointerEvent): void {
    if (e.pointerId !== this.stickPointer) return;
    this.centreStick();
  }

  /** The thumb is off the stick: it reads zero and its ring goes back to rest. */
  private centreStick(): void {
    this.stickPointer = -1;
    stickFromDrag(0, 0, TOUCH_STICK_RADIUS_PX, undefined, this.stick);
    this.stickDirty = true;
  }

  private lookDown(e: PointerEvent): void {
    if (this.lookPointer !== -1) return;
    this.lookPointer = e.pointerId;
    this.lookX = e.clientX;
    this.lookY = e.clientY;
  }

  private lookMove(e: PointerEvent): void {
    if (e.pointerId !== this.lookPointer) return;
    const t0 = performance.now();
    this.look.x += (e.clientX - this.lookX) * TOUCH_LOOK_SCALE;
    this.look.y += (e.clientY - this.lookY) * TOUCH_LOOK_SCALE;
    this.lookX = e.clientX;
    this.lookY = e.clientY;
    latency.input('drag', e.timeStamp, t0);
  }

  private lookUp(e: PointerEvent): void {
    if (e.pointerId === this.lookPointer) this.lookPointer = -1;
  }

  /** Let go of everything a finger holds: a button that left the layout under a finger would otherwise stay pressed. */
  private release(): void {
    for (const code of this.held.values()) this.emit('keyup', code);
    this.held.clear();
    this.lookPointer = -1;
    if (this.stickPointer !== -1) this.centreStick();
  }

  /**
   * Once a frame, before the game reads its input: show the buttons of the moment and move the stick's ring and knob to
   * where the thumb is. It writes to the page only when something changed; none of it animates (these change all day).
   */
  sync(context: ControlsContext): void {
    const mode = context.mode;
    if (mode !== this.mode) {
      this.release();
      this.mode = mode;
      this.root.dataset.mode = mode;
      this.viewLabel.textContent = mode === 'explore' ? 'Walk' : 'Explore';
    }
    const door: Door = mode === 'explore' ? 'none' : mode !== 'walk' ? 'exit' : context.canEnter ? 'enter' : 'none';
    if (door !== this.door) {
      this.door = door;
      this.root.dataset.door = door;
      if (door !== 'none') this.doorLabel.textContent = door === 'exit' ? 'Exit' : 'Enter';
    }
    if (!this.stickDirty) return;
    this.stickDirty = false;
    const shown = this.stickPointer !== -1;
    if (shown !== this.stickShown) {
      this.stickShown = shown;
      this.root.dataset.stick = shown ? 'on' : 'off';
    }
    if (!shown) return;
    this.base.style.transform = `translate3d(${this.originX}px,${this.originY}px,0)`;
    this.knob.style.transform = `translate3d(${this.stick.knobX.toFixed(1)}px,${this.stick.knobY.toFixed(1)}px,0)`;
  }
}
