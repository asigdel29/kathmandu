import type { ActivityView } from '../activities/types.ts';
import { Card, h } from './Cards.ts';
import { bilingual, farAway, heatWord, mmss, npr, routeStrip, stars } from './format.ts';
import type { Trigger } from './motion.ts';

export interface ActivityHudOptions {
  /** A choice was made by a button: 1 or 2. */
  onChoose(option: number): void;
}

/** A text node that only touches the DOM when its text changes (the HUD is called every frame). */
class Text {
  private last = '';
  constructor(readonly node: HTMLElement) {}
  set(s: string): void { if (s !== this.last) { this.last = s; this.node.textContent = s; } }
}

/**
 * The activity HUD as paper: one tag for the running activity (the taxi meter, the momo heat bar, the bus route strip,
 * the ride share rating) at the lower right, and one centred card for a question (the passenger's "Meter ma jaane ho?",
 * a ride request). It reads an ActivityView and draws it; nothing here decides anything. A card opens once, by the
 * system, with the 240 ms hinge tilt from scale .95; what it shows changes in 0 ms (a running fare, a heat bar and a
 * distance never animate, so nothing here has a transition).
 */
export class ActivityHud {
  private readonly t = {
    tag: new Text(h('span', { class: 'ah-tag latin' })), badge: new Text(h('span', { class: 'ah-badge' })),
    big: new Text(h('span', { class: 'ah-bigvalue' })), bigLabel: new Text(h('span', { class: 'ah-biglabel latin' })),
    l1: new Text(h('div', { class: 'ah-line' })), l2: new Text(h('div', { class: 'ah-line sub' })), l3: new Text(h('div', { class: 'ah-line sub' })),
    total: new Text(h('div', { class: 'ah-total' })),
    ctitle: new Text(h('div', { class: 'ch-title' })), csub: new Text(h('div', { class: 'ch-sub' })), c1: new Text(h('span')), c2: new Text(h('span')),
  };
  private bigRow = h('div', { class: 'ah-big' }, this.t.big.node, this.t.bigLabel.node);
  private heatFill = h('div', { class: 'ah-heatfill' });
  private heat = h('div', { class: 'ah-heat', role: 'meter', 'aria-label': 'Heat' }, this.heatFill);
  private stripLine = h('div', { class: 'ah-stripline' });
  private stripFill = h('div', { class: 'ah-stripfill' });
  private strip = h('div', { class: 'ah-strip' }, this.stripLine, this.stripFill);
  private stripKey = '';
  private b1 = h('button', { class: 'btn choice-btn', type: 'button', 'data-choice': '1' });
  private b2 = h('button', { class: 'btn choice-btn', type: 'button', 'data-choice': '2' });
  private choiceKey = '';
  private kind: ActivityView['kind'] = 'none';
  private asking = false;
  readonly card: Card;
  readonly choice: Card;
  /** How the question card leaves: by the system (the tilt), or at once when a key answered it. */
  closeVia: Trigger = 'system';

  constructor(parent: HTMLElement, private opts: ActivityHudOptions) {
    const t = this.t;
    const hinge = h('div', { class: 'tag activity', 'aria-live': 'off' },
      h('span', { class: 'hole' }), h('div', { class: 'ah-head' }, t.tag.node, t.badge.node), this.bigRow, this.heat, this.strip, t.l1.node, t.l2.node, t.l3.node, t.total.node);
    this.card = new Card(h('div', { id: 'activity', class: 'activity-wrap' }, hinge), hinge, 'bottom');

    this.b1.append(h('kbd', { class: 'key', text: '1' }), t.c1.node);
    this.b2.append(h('kbd', { class: 'key', text: '2' }), t.c2.node);
    this.b1.addEventListener('click', (e) => { this.pointer(e); this.opts.onChoose(1); });
    this.b2.addEventListener('click', (e) => { this.pointer(e); this.opts.onChoose(2); });
    const sheet = (cls: string) => h('div', { class: `sheet ${cls}` });
    const chinge = h('div', { class: 'stack choice' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, h('span', { class: 'hole' }), t.ctitle.node, t.csub.node, h('div', { class: 'ch-buttons' }, this.b1, this.b2)));
    this.choice = new Card(h('div', { id: 'choice', class: 'center', role: 'dialog', 'aria-label': 'Choice' }, chinge), chinge, 'top');
    parent.append(this.card.outer, this.choice.outer);
  }

  private pointer(e: MouseEvent): void { if (e.detail > 0) this.closeVia = 'pointer'; }

  /** Called every frame. */
  update(v: ActivityView): void {
    if (v.kind !== this.kind) {
      this.kind = v.kind;
      this.card.outer.dataset.kind = v.kind;
      this.stripKey = '';
      this.card.set(v.kind !== 'none', 'system');
    }
    const asking = (v.kind === 'taxi' && v.phase === 'haggle') || (v.kind === 'ride' && v.phase === 'request' && !!v.pickup);
    if (asking !== this.asking) {
      this.asking = asking;
      if (asking) { this.closeVia = 'system'; this.choice.set(true, 'system'); } else { this.choice.set(false, this.closeVia); this.closeVia = 'system'; }
    }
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
    t.tag.set('Taxi'); t.badge.set(v.night ? 'Night · +50 %' : '');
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
    if (v.phase === 'haggle') this.ask(`haggle:${v.destination?.name}:${v.offer?.fixed}`, '“Meter ma jaane ho?”', v.destination ? `To ${bilingual(v.destination.name, v.destination.nameNe)}` : '', 'Meter ma', `Fixed ${npr(v.offer?.fixed ?? 0)}`);
  }

  private momo(v: Extract<ActivityView, { kind: 'momo' }>): void {
    const t = this.t;
    t.tag.set('Momo'); t.badge.set(v.phase === 'deliver' ? heatWord(v.heat) : '');
    this.show(this.heat, v.phase !== 'done'); this.show(this.strip, false); this.show(this.bigRow, false);
    this.heat.dataset.heat = heatWord(v.heat).toLowerCase();
    this.heat.setAttribute('aria-valuenow', String(Math.round(v.heat * 100)));
    this.heatFill.style.transform = `scaleX(${Math.max(0, Math.min(1, v.heat)).toFixed(4)})`;
    if (v.phase === 'pickup') { t.l1.set(v.noPlaces ? 'Waiting for the map to load…' : v.restaurant ? `Collect the order at ${v.restaurant}` : 'No momo pasal within reach'); t.l2.set('Six minutes from the box to the door.'); }
    else if (v.phase === 'deliver') { t.l1.set(v.destination ? bilingual(v.destination.name, v.destination.nameNe) : ''); t.l2.set(`${v.destination ? farAway(v.destination.distanceM) : ''} · ${mmss(v.secondsLeft)} of heat left`); }
    else { t.l1.set('Momo aayo! Dhanyabad!'); t.l2.set(v.tip && v.tip > 0 ? `Tip ${npr(v.tip)}` : 'Cold, no tip'); }
    t.l3.set('');
    t.total.set(`Earned ${npr(v.total)} · ${v.deliveries} ${v.deliveries === 1 ? 'delivery' : 'deliveries'}`);
  }

  private bus(v: Extract<ActivityView, { kind: 'bus' }>): void {
    const t = this.t, s = routeStrip(v);
    t.tag.set(v.route.ref ? `Route ${v.route.ref}` : 'Bus'); t.badge.set(`${v.onboard} on board`);
    this.show(this.heat, false); this.show(this.strip, true); this.show(this.bigRow, false);
    const key = JSON.stringify(s.stops);
    if (key !== this.stripKey) {
      this.stripKey = key;
      this.strip.replaceChildren(this.stripLine, this.stripFill, ...s.stops.map((st) => h('div', { class: 'ah-stop', 'data-state': st.state }, h('span', { class: 'ah-dot' }), h('span', { class: 'ah-stopname', text: st.name }))));
    }
    this.stripFill.style.transform = `scaleX(${s.progress.toFixed(4)})`;
    t.l1.set(bilingual(s.title, s.titleNe));
    t.l2.set(`${s.nextLabel}: ${bilingual(s.next.name, s.next.nameNe)}`);
    t.l3.set(v.phase === 'done' ? 'Route complete' : v.phase === 'dwell' ? 'Boarding…' : `${farAway(v.distanceM)} · stop ${s.position}`);
    t.total.set('');
  }

  private ride(v: Extract<ActivityView, { kind: 'ride' }>): void {
    const t = this.t;
    t.tag.set('Ride share'); t.badge.set(v.streak > 0 ? `Streak ${v.streak}` : '');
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
