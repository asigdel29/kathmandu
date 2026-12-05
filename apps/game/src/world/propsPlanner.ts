/**
 * The main thread's side of the props worker: ask for the plan of a tile's props, get it back (undefined where there is no
 * worker or it failed, in which case the renderer works the plan out itself, as it always did).
 */
import type { Prop } from '@ktm/schema';
import type { PropPlan } from '../paper/props/plan.ts';
import { prints } from '../paper/prints/service.ts';
import type { PlanReply, PlanRequest } from './propsWorker.ts';

class PropsPlanner {
  private worker: Worker | null | undefined;
  private next = 1;
  private pending = new Map<number, (plan: PropPlan | undefined) => void>();

  private get(): Worker | null {
    if (this.worker !== undefined) return this.worker;
    this.worker = null;
    if (typeof Worker === 'undefined') return this.worker;
    try {
      const w = new Worker(new URL('./propsWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<PlanReply>) => {
        const done = this.pending.get(e.data.id); this.pending.delete(e.data.id);
        if (e.data.error) console.warn(`props plan: ${e.data.error}`);
        done?.(e.data.plan);
      };
      w.onerror = () => { this.worker = null; const stuck = [...this.pending.values()]; this.pending.clear(); for (const f of stuck) f(undefined); };
      this.worker = w;
    } catch { this.worker = null; }
    return this.worker;
  }

  /** Follows the print worker's switch: tests and captures work everything out on the spot. */
  get available(): boolean { return prints.enabled && this.get() !== null; }

  plan(props: readonly Prop[]): Promise<PropPlan | undefined> {
    const w = this.available ? this.get() : null;
    if (!w) return Promise.resolve(undefined);
    const id = this.next++;
    return new Promise((resolve) => { this.pending.set(id, resolve); w.postMessage({ id, props } satisfies PlanRequest); });
  }
}

export const propsPlanner = new PropsPlanner();
