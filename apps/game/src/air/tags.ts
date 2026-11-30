/**
 * The paper tag above a plane: a small cream card with a livery strip, the airline and callsign, the route, and the
 * altitude. DOM, in the interface's paper style (docs/paper-spec.md, Interface motion): enters in 140 ms ease-out, moves
 * only by transform, never animates what repeats. The text builders are pure so they can be tested.
 */
import type { LiveAircraft } from './LiveFlights.ts';
import { airlinePrefix } from './classify.ts';
import { liveryFor } from './livery.ts';

const FT_PER_M = 3.28084;

/** "10,300 ft" (barometric altitude above sea level, to the nearest 100), or "on ground". */
export function formatAltitude(a: Pick<LiveAircraft, 'onGround' | 'altM'>): string {
  if (a.onGround) return 'on ground';
  return `${(Math.round((a.altM * FT_PER_M) / 100) * 100).toLocaleString('en-US')} ft`;
}

/** "KTM → BDP" when the route is known, else what the plane is doing relative to the airport. */
export function formatRoute(a: Pick<LiveAircraft, 'route' | 'phase'>): string {
  const r = a.route;
  if (r?.from && r.to) return `${r.from.iata || r.from.city} → ${r.to.iata || r.to.city}`;
  return ({ ground: 'on the ground', arriving: 'arriving KTM', departing: 'departing KTM', passing: 'passing by' } as const)[a.phase];
}

export interface TagText { airline: string; callsign: string; route: string; altitude: string; tail: string }

export function tagText(a: LiveAircraft): TagText {
  const prefix = airlinePrefix(a.callsign);
  const lv = liveryFor(prefix);
  return {
    airline: a.route?.airline ?? (prefix ? lv.name : 'Aircraft'),
    callsign: a.callsign || a.reg || a.hex.toUpperCase(),
    route: formatRoute(a), altitude: formatAltitude(a), tail: lv.tail,
  };
}

/** Camera altitude (metres above sea level) above which tags are hidden: from up there a tag is clutter. */
export const TAG_HIDE_ABOVE_M = 12_000;
export const MAX_TAGS = 8;

export class TagLayer {
  private readonly root: HTMLElement;
  private readonly pool: { el: HTMLElement; airline: HTMLElement; call: HTMLElement; route: HTMLElement; alt: HTMLElement; stripe: HTMLElement; hex: string; key: string; shown: boolean }[] = [];
  constructor(parent: HTMLElement, private readonly onPick: (hex: string) => void) {
    this.root = document.createElement('div'); this.root.id = 'air-tags'; parent.appendChild(this.root);
  }

  private make() {
    const el = document.createElement('div'); el.className = 'air-tag'; el.hidden = true;
    const stripe = document.createElement('div'); stripe.className = 'stripe';
    const head = document.createElement('div'); head.className = 'head';
    const airline = document.createElement('span'); airline.className = 'al';
    const call = document.createElement('span'); call.className = 'cs';
    head.append(airline, call);
    const route = document.createElement('div'); route.className = 'route';
    const alt = document.createElement('div'); alt.className = 'alt';
    el.append(stripe, head, route, alt);
    const slot = { el, airline, call, route, alt, stripe, hex: '', key: '', shown: false };
    el.addEventListener('click', () => { if (slot.hex) this.onPick(slot.hex); });
    this.root.appendChild(el);
    this.pool.push(slot);
    return slot;
  }

  /** Show tags for `items` (aircraft with a screen position), hide the rest. `x`, `y` are CSS pixels of the tag's anchor. */
  show(items: { a: LiveAircraft; x: number; y: number; followed: boolean }[], hidden: boolean): void {
    const n = hidden ? 0 : Math.min(items.length, MAX_TAGS);
    for (let i = 0; i < Math.max(n, this.pool.length); i++) {
      const slot = this.pool[i] ?? (i < n ? this.make() : undefined);
      if (!slot) continue;
      if (i >= n) { if (slot.shown) { slot.el.hidden = true; slot.shown = false; slot.el.classList.remove('on'); } continue; }
      const it = items[i]!;
      const t = tagText(it.a);
      const key = `${t.airline}|${t.callsign}|${t.route}|${t.altitude}|${it.followed}`;
      if (slot.key !== key) {
        slot.key = key; slot.hex = it.a.hex;
        slot.airline.textContent = t.airline; slot.call.textContent = t.callsign; slot.route.textContent = t.route; slot.alt.textContent = t.altitude;
        slot.stripe.style.background = t.tail; slot.el.classList.toggle('followed', it.followed);
      }
      slot.hex = it.a.hex;
      slot.el.style.transform = `translate(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px) translate(-50%, -100%) rotate(-2.5deg)`;
      if (!slot.shown) { slot.el.hidden = false; slot.shown = true; requestAnimationFrame(() => slot.el.classList.add('on')); }
    }
  }

  get visibleCount(): number { return this.pool.filter((p) => p.shown).length; }
  dispose(): void { this.root.remove(); }
}

/** The small paper tag shown when the feed is down. */
export class HealthTag {
  private readonly el: HTMLElement;
  constructor(parent: HTMLElement) {
    this.el = document.createElement('div'); this.el.id = 'air-health'; this.el.className = 'air-health'; this.el.hidden = true;
    this.el.textContent = 'Air traffic: feed down, retrying';
    parent.appendChild(this.el);
  }
  set(down: boolean): void { if (this.el.hidden === !down) return; this.el.hidden = !down; }
  get visible(): boolean { return !this.el.hidden; }
}
