import type { ActivityView } from '../activities/types.ts';
import { el, flush } from './dom.ts';
import { bilingual, farAway, heatWord, mmss, npr, routeStrip, stars } from './format.ts';

export interface ActivityHudOptions {
  /** A choice was made (a button, or the key the game reads): 1 or 2. */
  onChoose(option: number): void;
}

/** A text node that only touches the DOM when its text changes (the HUD is called every frame). */
class Text {
  private last = '';
  constructor(readonly node: HTMLElement) {}
  set(s: string): void { if (s !== this.last) { this.last = s; this.node.textContent = s; } }
}

/**
 * The activity HUD: one card for the running activity (the taxi meter, the momo heat bar, the bus route strip, the ride
 * share rating) and one centred choice card (the passenger's "Meter ma jaane ho?", a ride request). It reads an
 * ActivityView and draws it; nothing here decides anything. A card enters once, from scale 0.95 and opacity 0, in 240 ms;
 * what it shows changes in 0 ms (a running fare, a heat bar and a distance never animate).
 */
export class ActivityHud {
  readonly card = el('div', 'paper-card card', '', { id: 'activity', 'data-open': 'false', 'aria-live': 'off' });
  readonly choice = el('div', 'paper-card card modal', '', { id: 'choice', role: 'dialog', 'data-open': 'false', 'aria-hidden': 'true' });
  private kind: ActivityView['kind'] = 'none';
  private t = {
    head: new Text(el('div', 'ah-head')), tag: new Text(el('span', 'ah-tag')), badge: new Text(el('span', 'ah-badge')),
    big: new Text(el('span', 'ah-bigvalue')), bigLabel: new Text(el('span', 'ah-biglabel')),
    l1: new Text(el('div', 'ah-line')), l2: new Text(el('div', 'ah-line sub')), l3: new Text(el('div', 'ah-line sub')),
    total: new Text(el('div', 'ah-total')),
    ctitle: new Text(el('div', 'ch-title')), csub: new Text(el('div', 'ch-sub')), c1: new Text(el('span', 'ch-label')), c2: new Text(el('span', 'ch-label')),
  };
  private bigRow = el('div', 'ah-big');
  private heat = el('div', 'ah-heat'); private heatFill = el('div', 'ah-heatfill');
  private strip = el('div', 'ah-strip'); private stripLine = el('div', 'ah-stripline'); private stripFill = el('div', 'ah-stripfill');
  private stripKey = '';
  private choiceKey = '';
  private b1 = el('button', 'btn choice-btn', '', { type: 'button', 'data-choice': '1' });
  private b2 = el('button', 'btn choice-btn', '', { type: 'button', 'data-choice': '2' });

  constructor(parent: HTMLElement, private opts: ActivityHudOptions) {
    const t = this.t;
    t.head.node.append(t.tag.node, t.badge.node);
    this.heat.append(this.heatFill);
    this.strip.append(this.stripLine, this.stripFill);
    this.bigRow.append(t.big.node, t.bigLabel.node);
    this.card.append(t.head.node, this.bigRow, this.heat, this.strip, t.l1.node, t.l2.node, t.l3.node, t.total.node);
    this.b1.append(el('kbd', '', '1'), t.c1.node); this.b2.append(el('kbd', '', '2'), t.c2.node);
    this.b1.addEventListener('click', () => this.opts.onChoose(1));
    this.b2.addEventListener('click', () => this.opts.onChoose(2));
    const row = el('div', 'ch-buttons'); row.append(this.b1, this.b2);
    this.choice.append(t.ctitle.node, t.csub.node, row);
    parent.append(this.card, this.choice);
  }

  /** Called every frame. */
  update(v: ActivityView): void {
    if (v.kind !== this.kind) {
      this.kind = v.kind;
      this.card.dataset.kind = v.kind;
      this.stripKey = '';
      if (v.kind !== 'none') { flush(this.card); this.card.dataset.open = 'true'; } else this.card.dataset.open = 'false';
    }
    const asking = (v.kind === 'taxi' && v.phase === 'haggle') || (v.kind === 'ride' && v.phase === 'request' && !!v.pickup);
    if (asking !== (this.choice.dataset.open === 'true')) { this.choice.dataset.open = String(asking); this.choice.setAttribute('aria-hidden', String(!asking)); }
    switch (v.kind) {
      case 'taxi': this.taxi(v); break;
      case 'momo': this.momo(v); break;
      case 'bus': this.bus(v); break;
      case 'ride': this.ride(v); break;
      default: break;
    }
  }

  private show(e: HTMLElement, on: boolean): void { if (e.hidden === on) e.hidden = !on; }

  private taxi(v: Extract<ActivityView, { kind: 'taxi' }>): void {
    const t = this.t;
    t.tag.set('TAXI'); t.badge.set(v.night ? 'Night · +50 %' : '');
    this.show(this.heat, false); this.show(this.strip, false); this.show(this.bigRow, true);
    t.bigLabel.set(v.phase === 'seek' || v.phase === 'haggle' ? '' : v.meter ? 'Meter' : 'Fixed');
    t.big.set(v.phase === 'seek' ? 'For hire' : npr(v.fare));
    if (v.phase === 'seek') {
      t.l1.set(v.noPlaces ? 'Waiting for the map to load…' : v.nearestM !== undefined ? 'People are waving. Stop beside one.' : 'Drive on: nobody is waving yet.');
      t.l2.set(v.nearestM !== undefined ? `Nearest ${farAway(v.nearestM)}` : '');
    } else if (v.destination) {
      t.l1.set(bilingual(v.destination.name, v.destination.nameNe));
      t.l2.set(v.phase === 'paid' ? 'Fare paid' : `${farAway(v.destination.distanceM)} to go`);
    } else { t.l1.set(v.phase === 'paid' ? 'Fare paid' : ''); t.l2.set(''); }
    t.l3.set('');
    t.total.set(`Total ${npr(v.total)} · ${v.rides} ${v.rides === 1 ? 'ride' : 'rides'}`);
    if (v.phase === 'haggle') this.ask(`haggle:${v.destination?.name}:${v.offer?.fixed}`, '“Meter ma jaane ho?”', v.destination ? `To ${bilingual(v.destination.name, v.destination.nameNe)}` : '', 'Ho, meter ma', `Fixed ${npr(v.offer?.fixed ?? 0)}`);
  }

  private momo(v: Extract<ActivityView, { kind: 'momo' }>): void {
    const t = this.t;
    t.tag.set('MOMO'); t.badge.set(v.phase === 'deliver' ? heatWord(v.heat) : '');
    this.show(this.heat, v.phase !== 'done'); this.show(this.strip, false); this.show(this.bigRow, false);
    this.heat.dataset.heat = heatWord(v.heat).toLowerCase();
    this.heatFill.style.transform = `scaleX(${Math.max(0, Math.min(1, v.heat)).toFixed(4)})`;
    if (v.phase === 'pickup') { t.l1.set(v.noPlaces ? 'Waiting for the map to load…' : v.restaurant ? `Collect the order at ${v.restaurant}` : 'No momo pasal within reach'); t.l2.set('Six minutes from the box to the door.'); }
    else if (v.phase === 'deliver') { t.l1.set(v.destination ? bilingual(v.destination.name, v.destination.nameNe) : ''); t.l2.set(`${v.destination ? farAway(v.destination.distanceM) : ''} · ${mmss(v.secondsLeft)} of heat left`); }
    else { t.l1.set('Momo aayo! Dhanyabad!'); t.l2.set(v.tip && v.tip > 0 ? `Tip ${npr(v.tip)}` : 'Cold, no tip'); }
    t.l3.set('');
    t.total.set(`Earned ${npr(v.total)} · ${v.deliveries} ${v.deliveries === 1 ? 'delivery' : 'deliveries'}`);
  }

  private bus(v: Extract<ActivityView, { kind: 'bus' }>): void {
    const t = this.t, s = routeStrip(v);
    t.tag.set(v.route.ref ? `ROUTE ${v.route.ref}` : 'BUS'); t.badge.set(`${v.onboard} on board`);
    this.show(this.heat, false); this.show(this.strip, true); this.show(this.bigRow, false);
    const key = JSON.stringify(s.stops);
    if (key !== this.stripKey) {
      this.stripKey = key;
      this.strip.replaceChildren(this.stripLine, this.stripFill, ...s.stops.map((st) => { const d = el('div', 'ah-stop'); d.dataset.state = st.state; d.append(el('span', 'ah-dot'), el('span', 'ah-stopname', st.name)); return d; }));
    }
    this.stripFill.style.transform = `scaleX(${s.progress.toFixed(4)})`;
    t.l1.set(bilingual(s.title, s.titleNe));
    t.l2.set(`${s.nextLabel}: ${bilingual(s.next.name, s.next.nameNe)}`);
    t.l3.set(v.phase === 'done' ? 'Route complete' : v.phase === 'dwell' ? 'Boarding…' : `${farAway(v.distanceM)} · stop ${s.position}`);
    t.total.set('');
  }

  private ride(v: Extract<ActivityView, { kind: 'ride' }>): void {
    const t = this.t;
    t.tag.set('RIDE SHARE'); t.badge.set(v.streak > 0 ? `Streak ${v.streak}` : '');
    this.show(this.heat, false); this.show(this.strip, false); this.show(this.bigRow, v.phase === 'rate');
    if (v.phase === 'rate') { t.big.set(stars(v.rating ?? 0)); t.bigLabel.set(''); }
    if (v.phase === 'request') {
      t.l1.set(v.noPlaces ? 'Waiting for the map to load…' : v.pickup ? '' : 'Looking for a request…'); t.l2.set(''); t.l3.set('');
      if (v.pickup) this.ask(`ride:${v.pickup.name}:${v.drop?.name}`, 'Ride request', `${bilingual(v.pickup.name, v.pickup.nameNe)} → ${v.drop ? bilingual(v.drop.name, v.drop.nameNe) : ''}`, 'Accept', 'Decline');
    } else if (v.phase === 'pickup') { t.l1.set(`Pick up at ${v.pickup ? bilingual(v.pickup.name, v.pickup.nameNe) : ''}`); t.l2.set(v.pickup ? `${farAway(v.pickup.distanceM)} away` : ''); t.l3.set(v.drop ? `Then to ${bilingual(v.drop.name, v.drop.nameNe)}` : ''); }
    else if (v.phase === 'drive') { t.l1.set(`Drop at ${v.drop ? bilingual(v.drop.name, v.drop.nameNe) : ''}`); t.l2.set(v.drop ? `${farAway(v.drop.distanceM)} to go` : ''); t.l3.set(''); }
    else { t.l1.set('Ride done'); t.l2.set(`Rated ${v.rating ?? 0} of 5`); t.l3.set(''); }
    t.total.set(`${v.rides} ${v.rides === 1 ? 'ride' : 'rides'} · ${v.streak} in a row rated 4 or more`);
  }

  /** Fill the choice card once per question (a changed key), not every frame. */
  private ask(key: string, title: string, sub: string, one: string, two: string): void {
    if (key === this.choiceKey) return;
    this.choiceKey = key;
    this.t.ctitle.set(title); this.t.csub.set(sub); this.t.c1.set(one); this.t.c2.set(two);
  }
}
