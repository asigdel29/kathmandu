import { h, pressable } from './Cards.ts';
import { keymap } from '../input/keymap.ts';
import { t } from './strings.ts';

/** What the camera cluster asks of the game. */
export interface CameraUiHandlers { onWalk(): void; onExit(): void; onHome(): void; onNorth(): void }

/** The compass needle's rotation: the camera looks along `headingDeg` (clockwise from north), so north is that far the other way round. */
export const needleRotation = (headingDeg: number): number => Math.round(-headingDeg * 10) / 10 + 0;

export const modeLabel = (mode: 'explore' | 'walk'): { text: string; cap: string; aria: string } => {
  const k = keymap.capOf('KeyV');
  return mode === 'explore' ? { text: t('cam.walk'), cap: k, aria: t('cam.walkAria', { k }) } : { text: t('cam.exit'), cap: k, aria: t('cam.exitAria', { k }) };
};

const NEEDLE = '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false"><path d="M24 5 30 25 24 22 18 25Z" fill="#8E3F2D" stroke="#3B2A1F" stroke-width=".8" stroke-linejoin="round"/><path d="M24 43 18 25 24 28 30 25Z" fill="#D9CBB0" stroke="#3B2A1F" stroke-width=".8" stroke-linejoin="round"/><circle cx="24" cy="25" r="2" fill="#EFE3C9" stroke="#3B2A1F" stroke-width=".7"/></svg>';
const HOME = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M3 12 12 4l9 8h-2.5v8h-4.5v-5h-4v5H5.5v-8Z" fill="#B0533A" stroke="#3B2A1F" stroke-width=".8" stroke-linejoin="round"/></svg>';

/**
 * The paper control cluster of the camera (top right, under the clock): a compass that faces north when pressed, a
 * Home button (Explore only) and the Walk / Exit button. Every change is instant: switching mode swaps the label in
 * place, and the compass needle is turned by setting its own `transform` each frame (no transition: it tracks the camera).
 */
export class CameraUi {
  readonly element: HTMLElement;
  private mode: 'explore' | 'walk' | undefined;
  private deg = NaN;
  private readonly needle = h('span', { class: 'needle', html: NEEDLE });
  private readonly compass = h('button', { class: 'btn compass', type: 'button', 'aria-label': t('cam.north', { k: 'N' }), title: t('cam.north', { k: 'N' }) }, this.needle, h('span', { class: 'n', text: 'N' }));
  private readonly home = h('button', { class: 'btn icon', type: 'button', 'aria-label': t('cam.home', { k: 'Home' }), title: t('cam.home', { k: 'Home' }), html: HOME });
  private readonly modeBtn = h('button', { class: 'btn primary', type: 'button' });

  constructor(parent: HTMLElement, private handlers: CameraUiHandlers) {
    this.element = h('div', { class: 'hud-cam' }, this.compass, h('div', { class: 'cam-row' }, this.home, this.modeBtn));
    parent.append(this.element);
    pressable(this.compass, () => handlers.onNorth());
    pressable(this.home, () => handlers.onHome());
    pressable(this.modeBtn, () => (this.mode === 'explore' ? handlers.onWalk() : handlers.onExit()));
    this.setMode('explore');
    keymap.onChange(() => { const m = this.mode; this.mode = undefined; if (m) this.setMode(m); });
  }

  /** The Walk button in Explore, the Exit button in Walk. Instant. */
  setMode(mode: 'explore' | 'walk'): void {
    if (mode === this.mode) return;
    this.mode = mode;
    const m = modeLabel(mode);
    this.modeBtn.replaceChildren(h('span', { text: m.text }), h('kbd', { class: 'key', text: m.cap }));
    this.modeBtn.setAttribute('aria-label', m.aria);
    this.modeBtn.title = m.aria;
    this.home.hidden = mode !== 'explore';
    this.compass.hidden = false;
  }

  /** Turn the needle to the camera's heading (degrees clockwise from north). */
  setHeading(headingDeg: number): void {
    const deg = needleRotation(headingDeg);
    if (deg === this.deg) return;
    this.deg = deg;
    this.needle.style.transform = `rotate(${deg}deg)`;
  }

  setVisible(v: boolean): void { this.element.hidden = !v; }
}
