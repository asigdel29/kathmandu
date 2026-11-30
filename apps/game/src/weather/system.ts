/** Which weather the game shows: the live feed, or a chosen preset; with the "Preview clear air" toggle. */
import { lookFor, type WeatherLook } from './mapping.ts';
import type { WeatherPoller } from './poller.ts';
import { FALLBACK, PRESETS } from './presets.ts';
import type { WeatherMode, WeatherState } from './types.ts';

export type WeatherSource = 'live' | 'offline' | 'preset';

const TITLE: Record<WeatherMode, string> = { live: 'Live', clear: 'Clear', overcast: 'Overcast', rain: 'Rain', mist: 'Mist' };

export class WeatherSystem {
  mode: WeatherMode;
  clearAir: boolean;
  private readonly poller: WeatherPoller;

  constructor(opts: { poller: WeatherPoller; mode?: WeatherMode; clearAir?: boolean }) {
    this.poller = opts.poller;
    this.mode = opts.mode ?? 'live';
    this.clearAir = opts.clearAir ?? false;
  }

  setMode(m: WeatherMode): void { this.mode = m; }
  setClearAir(b: boolean): void { this.clearAir = b; }
  poll(nowMs: number): void { this.poller.poll(nowMs); }

  /** The live data in Live mode (the dry-season default while offline), else the chosen preset. */
  state(nowMs: number): WeatherState {
    if (this.mode !== 'live') return PRESETS[this.mode];
    return this.poller.live(nowMs) ?? FALLBACK;
  }

  source(nowMs: number): WeatherSource {
    if (this.mode !== 'live') return 'preset';
    return this.poller.live(nowMs) ? 'live' : 'offline';
  }

  look(nowMs: number): WeatherLook { return lookFor(this.state(nowMs), { clearAir: this.clearAir }); }

  label(nowMs: number): string {
    const s = this.source(nowMs);
    return s === 'offline' ? 'Offline' : TITLE[this.mode];
  }
}
