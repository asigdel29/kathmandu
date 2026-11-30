import type { WeatherMode } from '../weather/types.ts';
import { WEATHER_MODES } from '../weather/types.ts';
import { Card, h, pressable } from './Cards.ts';
import type { Trigger } from './motion.ts';

/** What the sky card asks of the game. */
export interface SkyHandlers {
  onLiveClock(): void;
  onPlayDay(): void;
  onWeather(mode: WeatherMode): void;
  onClearAir(on: boolean): void;
}

export interface SkyState {
  clockMode: 'live' | 'play';
  weatherMode: WeatherMode;
  clearAir: boolean;
  /** "Live · 19 °C · PM2.5 61" or "Offline: showing a default sky". */
  status: string;
  tihar: boolean;
}

const TITLE: Record<WeatherMode, string> = { live: 'Live', clear: 'Clear', overcast: 'Overcast', rain: 'Rain', mist: 'Mist' };
const heading = (dev: string, latin: string) => h('h2', {}, h('span', { class: 'dev', lang: 'ne', text: dev }), h('span', { class: 'latin', text: latin }));
const sheet = (cls: string) => h('div', { class: `sheet ${cls}` });

/**
 * The sky card: the clock (Kathmandu's real time, or the day played fast) and the weather (the live feed or a chosen
 * sky), with the clear-air preview. A pointer press on the HUD's sky button opens it by the interface's short hinge
 * tilt; Esc closes it. Everything it shows comes in through `sync()`; the DOM only changes when a value does.
 */
export class SkyCard {
  readonly card: Card;
  private readonly live = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Live clock' }));
  private readonly play = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Play day' }));
  private readonly modes = new Map<WeatherMode, HTMLButtonElement>();
  private readonly air = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Preview clear air' }));
  private readonly status = h('p', { class: 'line' });
  private readonly note = h('p', { class: 'foot' });
  private key = '';
  private clearAir = false;

  constructor(root: HTMLElement, private handlers: SkyHandlers) {
    const weatherGrid = h('div', { class: 'sky-grid' });
    for (const m of WEATHER_MODES) {
      const b = h('button', { class: 'btn', type: 'button' }, h('span', { text: TITLE[m] }));
      this.modes.set(m, b);
      pressable(b, () => handlers.onWeather(m));
      weatherGrid.append(b);
    }
    const hinge = h('div', { class: 'stack sky' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('आकाश', 'Sky'),
        this.status,
        h('div', { class: 'sky-label', text: 'Clock' }), h('div', { class: 'sky-grid two' }, this.live, this.play),
        h('div', { class: 'sky-label', text: 'Weather' }), weatherGrid,
        h('div', { class: 'sky-label', text: 'Air' }), h('div', { class: 'sky-grid one' }, this.air),
        this.note));
    this.card = new Card(h('div', { class: 'center', role: 'dialog', 'aria-label': 'Sky' }, hinge), hinge, 'top');
    pressable(this.live, () => handlers.onLiveClock());
    pressable(this.play, () => handlers.onPlayDay());
    pressable(this.air, () => handlers.onClearAir(!this.clearAir));
    root.append(this.card.outer);
    // Esc closes the card first (the pause menu would otherwise take it)
    addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || !this.card.isOpen) return;
      e.stopImmediatePropagation(); e.preventDefault();
      this.card.set(false, 'key');
    }, true);
  }

  get isOpen(): boolean { return this.card.isOpen; }
  set(open: boolean, trigger: Trigger): void { this.card.set(open, trigger); }

  sync(s: SkyState): void {
    this.clearAir = s.clearAir;
    const k = JSON.stringify(s);
    if (k === this.key) return;
    this.key = k;
    const press = (b: HTMLElement, on: boolean) => b.setAttribute('aria-pressed', String(on));
    press(this.live, s.clockMode === 'live'); press(this.play, s.clockMode === 'play');
    for (const [m, b] of this.modes) press(b, s.weatherMode === m);
    press(this.air, s.clearAir);
    this.status.textContent = s.status;
    this.note.textContent = `${s.tihar ? 'Tihar lights are on. ' : ''}Weather and air: Open-Meteo.com (CC BY 4.0).`;
  }
}
