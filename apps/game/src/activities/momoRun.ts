import { arrived, describe, dist, placeInBand, type Run, type ToastSink, type XZ } from './common.ts';
import { HeatBar, momoPay, type MomoConfig } from './momo.ts';
import { npr, t } from '../ui/strings.late.ts';
import { rng, seedOf } from './rng.ts';
import type { ActivityActor, ActivityTick, ActivityView, MarkerTarget, WorldPlace } from './types.ts';

export interface MomoSession { total: number; deliveries: number }
type Phase = 'pickup' | 'deliver' | 'done';

/**
 * Momo delivery. A momo pasal (a place of kind `momo`, else any restaurant) hands you an order; the heat bar drains over six
 * minutes of game time; deliver it to a named place. The tip scales with the heat left.
 */
export class MomoRun implements Run {
  private phase: Phase = 'pickup';
  private pasal?: WorldPlace;
  private address?: WorldPlace;
  private heat: HeatBar;
  private pos: XZ = { x: 0, z: 0 };
  private serial = 0;
  private timer = 0;
  private tip = 0;
  private visited = new Set<string>();

  constructor(private places: () => readonly WorldPlace[], private toasts: ToastSink, private cfg: MomoConfig, private session: MomoSession, private seed: number) { this.heat = new HeatBar(cfg.heatDrainS); }

  /** The nearest momo pasal within range (any restaurant when there is none), not the one just visited when another exists. */
  private choosePasal(): void {
    const all = this.places();
    const near = (kinds: WorldPlace['kind'][], skip: boolean) => all.filter((p) => kinds.includes(p.kind) && !(skip && this.visited.has(p.id)) && dist(p, this.pos) <= this.cfg.pasalRangeM)
      .sort((a, b) => dist(a, this.pos) - dist(b, this.pos))[0];
    this.pasal = near(['momo'], true) ?? near(['restaurant'], true) ?? near(['momo', 'restaurant'], false);
    this.address = undefined;
    this.heat = new HeatBar(this.cfg.heatDrainS);
    this.phase = 'pickup';
  }

  tick(t: ActivityTick): void {
    this.pos = { x: t.x, z: t.z };
    const dt = Math.max(0, t.dt);
    if (this.phase === 'pickup') {
      if (!this.pasal) this.choosePasal();
      if (this.pasal && arrived(t, this.pasal, this.cfg.pickupRadiusM)) this.takeOrder();
    } else if (this.phase === 'deliver') {
      this.heat.update(dt);
      if (this.address && arrived(t, this.address, this.cfg.dropoffRadiusM)) this.deliver();
    } else {
      this.timer -= dt;
      if (this.timer <= 0) this.choosePasal();
    }
  }

  private takeOrder(): void {
    const pasal = this.pasal!;
    const r = rng(seedOf(this.seed, 'momo', this.serial++));
    this.address = placeInBand(this.places(), pasal, this.cfg.orderDistanceM.min, this.cfg.orderDistanceM.max, r, ['place', 'landmark'], new Set([pasal.id]));
    if (!this.address) return;
    this.visited.add(pasal.id);
    this.heat = new HeatBar(this.cfg.heatDrainS);
    this.phase = 'deliver';
    this.toasts.push(t('toast.orderTaken'), t('toast.for', { place: this.address.name }));
  }

  private deliver(): void {
    const pay = momoPay(this.heat.heat, this.cfg);
    this.session.total += pay.total; this.session.deliveries++;
    this.tip = pay.tip;
    this.toasts.push(t('ah.momoAayo'), pay.tip > 0 ? t('ah.tip', { amount: npr(pay.tip) }) : t('ah.coldNoTip'), 'narrative');
    this.phase = 'done'; this.timer = this.cfg.doneS;
  }

  choose(): void { /* no choices in a delivery */ }

  view(): ActivityView {
    const noPlaces = this.places().length === 0;
    return {
      kind: 'momo', phase: this.phase, heat: this.phase === 'pickup' ? 1 : this.heat.heat, secondsLeft: this.phase === 'pickup' ? this.cfg.heatDrainS : this.heat.secondsLeft,
      restaurant: this.pasal?.name ?? '', total: this.session.total, deliveries: this.session.deliveries,
      ...(this.phase === 'deliver' && this.address ? { destination: describe(this.address, this.pos) } : {}),
      ...(this.phase === 'done' ? { tip: this.tip } : {}),
      ...(noPlaces ? { noPlaces: true } : {}),
    };
  }

  markers(): MarkerTarget[] {
    if (this.phase === 'pickup' && this.pasal) return [{ x: this.pasal.x, z: this.pasal.z, radius: this.cfg.pickupRadiusM, current: true }];
    if (this.phase === 'deliver' && this.address) return [{ x: this.address.x, z: this.address.z, radius: this.cfg.dropoffRadiusM, current: true }];
    return [];
  }

  actors(): ActivityActor[] {
    // the cook at the pasal holds the order out
    if (this.phase === 'pickup' && this.pasal) return [{ id: `pasal:${this.pasal.id}`, x: this.pasal.x, z: this.pasal.z, yaw: 0, pose: 'wave', variant: 0 }];
    return [];
  }
}
