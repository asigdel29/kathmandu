/** The props worker: dresses a tile's props (see paper/props/plan.ts) and sends the plan back as transferred arrays. */
import { planBuffers, planProps, type PropPlan } from '../paper/props/plan.ts';
import type { Prop } from '@ktm/schema';

export interface PlanRequest { id: number; props: readonly Prop[] }
export interface PlanReply { id: number; plan?: PropPlan; ms: number; error?: string }

const scope = self as unknown as { onmessage: ((e: MessageEvent<PlanRequest>) => void) | null; postMessage(m: PlanReply, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, props } = e.data;
  const t0 = performance.now();
  try {
    const plan = planProps(props);
    scope.postMessage({ id, plan, ms: performance.now() - t0 }, planBuffers(plan));
  } catch (err) {
    scope.postMessage({ id, ms: performance.now() - t0, error: err instanceof Error ? err.message : String(err) }, []);
  }
};
