import type { ActivityView } from '../activities/types.ts';
import { Card, h } from './Cards.ts';
import { bilingual, farAway, heatText, heatWord, mmss, npr, routeStrip, stars } from './format.ts';
import { plural, t as tr } from './strings.late.ts';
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
  private heat = h('div', { class: 'ah-heat', role: 'meter', 'aria-label': tr('ah.heat') }, this.heatFill);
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
    this.choice = new Card(h('div', { id: 'choice', class: 'center', role: 'dialog', 'aria-label': tr('ah.choice') }, chinge), chinge, 'top');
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
    t.tag.set(tr('ah.taxi')); t.badge.set(v.night ? tr('ah.night') : '');
    this.show(this.heat, false); this.show(this.strip, false); this.show(this.bigRow, true);
    t.bigLabel.set(v.phase === 'seek' || v.phase === 'haggle' ? '' : tr(v.meter ? 'ah.meter' : 'ah.fixed'));
    t.bigLabel.node.toggleAttribute('data-fixed', !v.meter); // the small tag on touch keeps this word only: a fixed price does not tick
    t.big.set(v.phase === 'seek' ? tr('ah.forHire') : npr(v.fare));
    if (v.phase === 'seek') {
      t.l1.set(tr(v.noPlaces ? 'ah.mapLoading' : v.nearestM !== undefined ? 'ah.waving' : 'ah.nobody'));
      t.l2.set(v.nearestM !== undefined ? tr('ah.nearest', { d: farAway(v.nearestM) }) : '');
    } else if (v.destination) {
      t.l1.set(bilingual(v.destination.name, v.destination.nameNe));
      t.l2.set(v.phase === 'paid' ? tr('ah.farePaid') : tr('ah.toGo', { d: farAway(v.destination.distanceM) }));
    } else { t.l1.set(v.phase === 'paid' ? tr('ah.farePaid') : ''); t.l2.set(''); }
    t.l3.set('');
    t.total.set(tr('ah.total', { amount: npr(v.total), rides: plural(v.rides, 'ah.ride.one', 'ah.ride.other') }));
    if (v.phase === 'haggle') this.ask(`haggle:${v.destination?.name}:${v.offer?.fixed}`, tr('ah.haggle'), v.destination ? tr('ah.to', { place: bilingual(v.destination.name, v.destination.nameNe) }) : '', tr('ah.meterMa'), tr('ah.fixedFare', { amount: npr(v.offer?.fixed ?? 0) }));
  }

  private momo(v: Extract<ActivityView, { kind: 'momo' }>): void {
    const t = this.t;
    t.tag.set(tr('ah.momo')); t.badge.set(v.phase === 'deliver' ? heatText(v.heat) : '');
    this.show(this.heat, v.phase !== 'done'); this.show(this.strip, false); this.show(this.bigRow, false);
    this.heat.dataset.heat = heatWord(v.heat);
    this.heat.setAttribute('aria-valuenow', String(Math.round(v.heat * 100)));
    this.heatFill.style.transform = `scaleX(${Math.max(0, Math.min(1, v.heat)).toFixed(4)})`;
    if (v.phase === 'pickup') { t.l1.set(v.noPlaces ? tr('ah.mapLoading') : v.restaurant ? tr('ah.collect', { place: v.restaurant }) : tr('ah.noPasal')); t.l2.set(tr('ah.sixMinutes')); }
    else if (v.phase === 'deliver') { t.l1.set(v.destination ? bilingual(v.destination.name, v.destination.nameNe) : ''); t.l2.set(tr('ah.heatLeft', { d: v.destination ? farAway(v.destination.distanceM) : '', time: mmss(v.secondsLeft) })); }
    else { t.l1.set(tr('ah.momoAayo')); t.l2.set(v.tip && v.tip > 0 ? tr('ah.tip', { amount: npr(v.tip) }) : tr('ah.coldNoTip')); }
    t.l3.set('');
    t.total.set(tr('ah.earned', { amount: npr(v.total), deliveries: plural(v.deliveries, 'ah.delivery.one', 'ah.delivery.other') }));
  }

  private bus(v: Extract<ActivityView, { kind: 'bus' }>): void {
    const t = this.t, s = routeStrip(v);
    t.tag.set(v.route.ref ? tr('ah.route', { ref: v.route.ref }) : tr('ah.bus')); t.badge.set(tr('ah.onBoard', { n: v.onboard }));
    this.show(this.heat, false); this.show(this.strip, true); this.show(this.bigRow, false);
    const key = JSON.stringify(s.stops);
    if (key !== this.stripKey) {
      this.stripKey = key;
      this.strip.replaceChildren(this.stripLine, this.stripFill, ...s.stops.map((st) => h('div', { class: 'ah-stop', 'data-state': st.state }, h('span', { class: 'ah-dot' }), h('span', { class: 'ah-stopname', text: st.name }))));
    }
    this.stripFill.style.transform = `scaleX(${s.progress.toFixed(4)})`;
    t.l1.set(bilingual(s.title, s.titleNe));
    t.l2.set(`${s.nextLabel}: ${bilingual(s.next.name, s.next.nameNe)}`);
    t.l3.set(v.phase === 'done' ? tr('ah.routeDone') : v.phase === 'dwell' ? tr('ah.boarding') : tr('ah.stopOf', { d: farAway(v.distanceM), pos: s.position }));
    t.total.set('');
  }

  private ride(v: Extract<ActivityView, { kind: 'ride' }>): void {
    const t = this.t;
    t.tag.set(tr('ah.rideShare')); t.badge.set(v.streak > 0 ? tr('ah.streak', { n: v.streak }) : '');
    this.show(this.heat, false); this.show(this.strip, false); this.show(this.bigRow, v.phase === 'rate');
    if (v.phase === 'rate') { t.big.set(stars(v.rating ?? 0)); t.bigLabel.set(''); }
    if (v.phase === 'request') {
      t.l1.set(v.noPlaces ? tr('ah.mapLoading') : v.pickup ? '' : tr('ah.looking')); t.l2.set(''); t.l3.set('');
      if (v.pickup) this.ask(`ride:${v.pickup.name}:${v.drop?.name}`, tr('ah.rideRequest'), `${bilingual(v.pickup.name, v.pickup.nameNe)} → ${v.drop ? bilingual(v.drop.name, v.drop.nameNe) : ''}`, tr('ah.accept'), tr('ah.decline'));
    } else if (v.phase === 'pickup') { t.l1.set(tr('ah.pickUp', { place: v.pickup ? bilingual(v.pickup.name, v.pickup.nameNe) : '' })); t.l2.set(v.pickup ? tr('ah.away', { d: farAway(v.pickup.distanceM) }) : ''); t.l3.set(v.drop ? tr('ah.thenTo', { place: bilingual(v.drop.name, v.drop.nameNe) }) : ''); }
    else if (v.phase === 'drive') { t.l1.set(tr('ah.dropAt', { place: v.drop ? bilingual(v.drop.name, v.drop.nameNe) : '' })); t.l2.set(v.drop ? tr('ah.toGo', { d: farAway(v.drop.distanceM) }) : ''); t.l3.set(''); }
    else { t.l1.set(tr('ah.rideDone')); t.l2.set(tr('ah.rated', { n: v.rating ?? 0 })); t.l3.set(''); }
    t.total.set(tr('ah.rideTotal', { rides: plural(v.rides, 'ah.ride.one', 'ah.ride.other'), n: v.streak }));
  }

  /** Fill the choice card once per question (a changed key), not every frame. */
  private ask(key: string, title: string, sub: string, one: string, two: string): void {
    if (key === this.choiceKey) return;
    this.choiceKey = key;
    this.t.ctitle.set(title); this.t.csub.set(sub); this.t.c1.set(one); this.t.c2.set(two);
  }
}
