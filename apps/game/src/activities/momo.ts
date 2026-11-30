import { MomoConfig } from '@ktm/schema';
import momoJson from './momo.json';

export { MomoConfig };
export const MOMO: MomoConfig = MomoConfig.parse(momoJson);

/**
 * The heat of the momo in the box: 1 hot, falling in a straight line to 0 over `drainS` seconds of simulated time. A tick
 * of 0 s (a hidden tab) spends nothing; heat never rises again and never goes below 0.
 */
export class HeatBar {
  private h = 1;
  constructor(private drainS: number = MOMO.heatDrainS) {}

  get heat(): number { return this.h; }
  get secondsLeft(): number { return this.h * this.drainS; }
  get cold(): boolean { return this.h <= 0; }

  update(dt: number): void {
    if (dt > 0) { this.h = Math.max(0, this.h - dt / this.drainS); if (this.h < 1e-9) this.h = 0; } // 21,600 float steps leave dust
  }
}

/** Fee and tip for a delivery at a given heat: the tip scales with the heat left; cold momo cost the fee its cut. */
export function momoPay(heat: number, cfg: MomoConfig = MOMO): { fee: number; tip: number; total: number } {
  const h = Math.min(1, Math.max(0, heat));
  const tip = Math.round(cfg.maxTip * h);
  const fee = h > 0 ? cfg.baseFee : Math.round(cfg.baseFee * (1 - cfg.coldFeePct / 100));
  return { fee, tip, total: fee + tip };
}
