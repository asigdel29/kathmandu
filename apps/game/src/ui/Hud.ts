import type * as THREE from 'three';
import { localToLonLat, tileId, tileIndexAt } from '@ktm/geo';
import { formatDistance } from '../map/waypoint.ts';
import { Card, h, pressable } from './Cards.ts';
import { arrowIcon, cloudIcon, pauseIcon, skyIcon, skyPhase, soundIcon, type SkyPhase } from './icons.ts';
import type { Prompt } from './controls.ts';
import type { Place } from './places.ts';

const UPDATE_INTERVAL_S = 0.25;

export function formatClock(timeOfDay: number): string {
  const mins = Math.round((((timeOfDay % 24) + 24) % 24) * 60) % (24 * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** The air temperature as the tag shows it: whole degrees Celsius. */
export function formatTemp(c: number): string { return `${Math.round(c) || 0}°C`; }

export function formatSpeed(kmh: number): string { return `${Math.round(Math.abs(kmh))} km/h`; }

export function formatTraffic(n: number): string { return `${n} ${n === 1 ? 'vehicle' : 'vehicles'}`; }

/** Waypoint arrow rotation: the target's bearing relative to where the camera looks, degrees in [-180, 180). */
export function relativeBearing(bearingDeg: number, cameraHeadingDeg: number): number {
  return ((((bearingDeg - cameraHeadingDeg + 180) % 360) + 360) % 360) - 180;
}

/** The light the paper tags sit in: day, dusk (golden hour and dawn) or night, from the game hour. */
export function toneFor(hour: number, sun?: { sunrise: number; sunset: number }): 'day' | 'dusk' | 'night' {
  const p = skyPhase(hour, sun);
  return p === 'golden' ? 'dusk' : p;
}

export interface HudHandlers { onPause(): void; onSound(): void; onSky?(): void }

/**
 * The HUD as printed paper tags: the place name in Devanagari and Latin (top left), the clock with a pause and a
 * sound button (top right), the speed while driving (bottom right), the waypoint above the minimap. Every update is
 * instant: text changes in place, nothing animates (docs/paper-spec.md, Interface motion). `#hud` still carries a
 * plain-text debug line (tile, position, fps, traffic) that only `?debug` shows.
 */
export class Hud {
  private fps = 60;
  private acc = UPDATE_INTERVAL_S;
  private wp?: { card: Card; arrow: HTMLElement; text: HTMLElement; deg: number };
  private readonly debugEl = h('div', { class: 'hud-debug' });
  private readonly dev = h('div', { class: 'dev', lang: 'ne' });
  private readonly latin = h('div', { class: 'latin' });
  private readonly time = h('span', { class: 'time' });
  private readonly sky = h('span', { class: 'sky' });
  private readonly temp = h('span', { class: 'temp', hidden: '' });
  private readonly mode = h('span', { class: 'mode', hidden: '' });
  private readonly skyBtn = h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Sky and weather', title: 'Sky and weather' });
  private sun: { sunrise: number; sunset: number } | undefined;
  private readonly pauseBtn = h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Pause (P)', title: 'Pause (P)' });
  private readonly soundBtn = h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Sound (N)', title: 'Sound (N)' });
  private readonly speedNum = h('span', { class: 'num' });
  private readonly extra = h('span', { class: 'extra' });
  private readonly speed = h('div', { class: 'tag speed', hidden: '' }, this.speedNum, h('span', { class: 'unit', text: 'km/h' }), this.extra);
  private readonly promptKey = h('span', { class: 'key' });
  private readonly promptText = h('span', { class: 'what' });
  private readonly promptTag = h('div', { class: 'tag reach', hidden: '' }, this.promptKey, this.promptText);
  private promptNow = '';
  private readonly placeTag = h('div', { class: 'tag place', 'aria-live': 'polite' }, h('span', { class: 'hole' }), this.dev, this.latin);
  private phase: SkyPhase | undefined;
  private muted: boolean | undefined;
  private paused: boolean | undefined;
  private place = '';
  private tone = '';

  constructor(private el: HTMLElement, handlers: HudHandlers = { onPause() {}, onSound() {} }) {
    const clock = h('div', { class: 'tag clock', 'aria-label': 'Game time' }, this.sky, this.time, this.temp, this.mode);
    el.append(
      h('div', { class: 'hud-tl' }, this.placeTag),
      h('div', { class: 'hud-tr' }, clock, this.pauseBtn, this.soundBtn, this.skyBtn),
      h('div', { class: 'hud-br' }, this.speed),
      h('div', { class: 'hud-bc' }, this.promptTag),
      this.debugEl,
    );
    this.skyBtn.innerHTML = cloudIcon();
    pressable(this.skyBtn, () => handlers.onSky?.());
    pressable(this.pauseBtn, handlers.onPause);
    pressable(this.soundBtn, handlers.onSound);
    this.setMuted(false);
    this.setPaused(false);
    this.placeTag.hidden = true;
  }

  /** A second line on the speed tag (the height above the ground while flying); empty text hides it. Instant. */
  setExtra(text: string): void {
    if (this.extra.textContent !== text) this.extra.textContent = text;
    const hide = text === '';
    if (this.extra.hidden !== hide) this.extra.hidden = hide; // an attribute written with its own value is still a DOM write
  }

  /**
   * The prompt for the action in reach ("E Enter taxi"); undefined hides it. Call it every frame: it shows in the frame the
   * action comes in reach and goes in the frame it leaves, and it never animates (a repeated action). It writes only on a change.
   */
  setPrompt(p: Prompt | undefined): void {
    const key = p ? `${p.control}|${p.text}` : '';
    if (key === this.promptNow) return;
    this.promptNow = key;
    if (p) { this.promptKey.textContent = p.control; this.promptText.textContent = p.text; }
    this.promptTag.hidden = !p;
  }

  /** The name tag. Changes in place, instantly. */
  setPlace(p: Place): void {
    const key = `${p.dev}|${p.latin}`;
    if (key === this.place) return;
    this.place = key;
    this.dev.textContent = p.dev;
    this.latin.textContent = p.latin;
    this.placeTag.hidden = !p.latin;
  }

  /** The day's sunrise and sunset (the sky icon follows them), the air temperature (undefined hides it) and whether the clock is live or playing. */
  setSky(info: { sun?: { sunrise: number; sunset: number }; tempC?: number; live?: boolean }): void {
    this.sun = info.sun;
    const t = info.tempC === undefined ? '' : formatTemp(info.tempC);
    if (this.temp.textContent !== t) { this.temp.textContent = t; this.temp.hidden = t === ''; }
    const m = info.live === undefined ? '' : info.live ? 'live' : 'play';
    if (this.mode.textContent !== m) { this.mode.textContent = m; this.mode.hidden = m === ''; }
  }

  setMuted(muted: boolean): void {
    if (muted === this.muted) return;
    this.muted = muted;
    this.soundBtn.innerHTML = soundIcon(muted);
    this.soundBtn.setAttribute('aria-pressed', String(muted));
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    this.pauseBtn.innerHTML = pauseIcon(paused);
    this.pauseBtn.setAttribute('aria-pressed', String(paused));
  }

  /** Waypoint distance and arrow (relDeg: 0 = straight ahead, 90 = right); hidden when info is undefined. */
  setWaypoint(info?: { distance: number; relDeg: number }): void {
    if (!info) { this.wp?.card.set(false); return; }
    if (!this.wp) {
      const outer = h('div', { id: 'waypoint' });
      const hinge = h('div', { class: 'tag waypoint' });
      const arrow = h('span', { class: 'arrow', html: arrowIcon() });
      const text = h('span', { class: 'dist' });
      hinge.append(arrow, text);
      outer.append(hinge);
      document.body.appendChild(outer);
      this.wp = { card: new Card(outer, hinge, 'bottom'), arrow, text, deg: NaN };
    }
    const w = this.wp;
    w.card.set(true);
    if (!(Math.abs(info.relDeg - w.deg) < 0.5)) { w.deg = info.relDeg; w.arrow.style.transform = `rotate(${info.relDeg.toFixed(1)}deg)`; }
    const t = `waypoint ${formatDistance(info.distance)}`;
    if (w.text.textContent !== t) w.text.textContent = t;
  }

  /** speedKmh is shown while driving; leave it undefined on foot. trafficCount is shown while traffic is on. */
  update(dt: number, pos: THREE.Vector3, timeOfDay: number, paused = false, speedKmh?: number, trafficCount?: number): void {
    if (dt > 0) this.fps += (1 / dt - this.fps) * Math.min(1, dt * 2);
    this.acc += dt;
    if (this.acc < UPDATE_INTERVAL_S) return;
    this.acc = 0;
    let tile = '-';
    try { const { i, j } = tileIndexAt(pos.x, pos.z); tile = tileId(i, j); } catch { /* outside the grid */ }
    const { lon, lat } = localToLonLat(pos.x, pos.z);
    const info = `${tile}  ${pos.x.toFixed(1)},${pos.z.toFixed(1)}  ${lon.toFixed(5)},${lat.toFixed(5)}  ${Math.round(this.fps)} fps  t=${formatClock(timeOfDay)}${paused ? ' (paused)' : ''}${trafficCount === undefined ? '' : `  ${formatTraffic(trafficCount)}`}`;
    this.debugEl.textContent = speedKmh === undefined ? info : `${formatSpeed(speedKmh)}  ${info}`;

    const clockText = formatClock(timeOfDay);
    if (this.time.textContent !== clockText) this.time.textContent = clockText;
    const phase = skyPhase(timeOfDay, this.sun);
    if (phase !== this.phase) { this.phase = phase; this.sky.innerHTML = skyIcon(phase); }
    const tone = toneFor(timeOfDay, this.sun);
    if (tone !== this.tone) { this.tone = tone; document.documentElement.dataset.tone = tone; }
    if (speedKmh === undefined) { if (!this.speed.hidden) this.speed.hidden = true; }
    else { if (this.speed.hidden) this.speed.hidden = false; const n = String(Math.round(Math.abs(speedKmh))); if (this.speedNum.textContent !== n) this.speedNum.textContent = n; }
  }
}
