/**
 * The main thread's side of the tile worker: send it a tile's building meshes, get what the dressing works out back
 * (undefined where there is no worker or it failed: the caller then runs the same job itself, `runDress`).
 */
import { prints } from '../paper/prints/service.ts';
import { requestBuffers, type DressRequest, type DressResult } from './dressJob.ts';
import type { TileReply, TileRequest } from './tileWorker.ts';

class TileWork {
  readonly totals = { jobs: 0, failed: 0 };
  private worker: Worker | null | undefined;
  private next = 1;
  private pending = new Map<number, (r: DressResult | undefined) => void>();

  private get(): Worker | null {
    if (this.worker !== undefined) return this.worker;
    this.worker = null;
    if (typeof Worker === 'undefined') return this.worker;
    try {
      const w = new Worker(new URL('./tileWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<TileReply>) => {
        const done = this.pending.get(e.data.id); this.pending.delete(e.data.id);
        if (e.data.error) { this.totals.failed++; console.warn(`tile work: ${e.data.error}`); } else this.totals.jobs++;
        done?.(e.data.result);
      };
      w.onerror = () => { this.worker = null; const stuck = [...this.pending.values()]; this.pending.clear(); for (const f of stuck) f(undefined); };
      this.worker = w;
    } catch { this.worker = null; }
    return this.worker;
  }

  /** Follows the print worker's switch: tests and captures work everything out on the spot. */
  get available(): boolean { return prints.enabled && this.get() !== null; }

  /** `req` must own its arrays (`dressRequest(..., copy = true)`): they move to the worker. */
  dress(req: DressRequest): Promise<DressResult | undefined> {
    const w = this.available ? this.get() : null;
    if (!w) return Promise.resolve(undefined);
    const id = this.next++;
    return new Promise((resolve) => { this.pending.set(id, resolve); w.postMessage({ id, req } satisfies TileRequest, requestBuffers(req)); });
  }
}

export const tileWork = new TileWork();
