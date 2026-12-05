/**
 * What a tile's props come to once they are dressed: the props the renderer draws, the pieces that stand with them
 * (pots, tufts, crates: dressing.ts) and the variant of each. Pure arithmetic over the tile's own list, so it is done in a
 * worker as the tile loads and the main thread only lays the result out (PropsRenderer); with no worker it is done on the
 * spot, by the same function, with the same answer.
 */
import type { Prop } from '@ktm/schema';
import { dressFor } from './dressing.ts';
import { assignVariants, RENDERED, type PropType } from './meta.ts';

type PropLike = Pick<Prop, 'type' | 'x' | 'y' | 'z' | 'rotY' | 'scale'>;

/** Every prop of a tile as parallel arrays, the tile's own props first (`kept` of them) and their companions after. */
export interface PropPlan {
  count: number;
  /** How many of the `count` come from the tile's own list (the rest are the dressing derived from them). */
  kept: number;
  /** Prop type names; `type[i]` indexes this. */
  types: string[];
  type: Uint16Array;
  /** Doubles, not floats: the placement hashes read the exact position, and a rounded one would turn some of them. */
  x: Float64Array; y: Float64Array; z: Float64Array; rotY: Float64Array; scale: Float64Array;
  variant: Uint8Array;
}

/** The plan of a list. With `given` variants (a showcase page that picks its own) the list is used as it is, drawn and undressed. */
export function planProps(list: readonly PropLike[], given?: ArrayLike<number>): PropPlan {
  const kept = given ? list : list.filter((p) => RENDERED.has(p.type as PropType));
  const all: readonly PropLike[] = given ? kept : [...kept, ...(dressFor(kept) as unknown as PropLike[])];
  const variants = given ?? assignVariants(all);
  const n = all.length;
  const types: string[] = [], index = new Map<string, number>();
  const plan: PropPlan = { count: n, kept: kept.length, types, type: new Uint16Array(n), x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n), rotY: new Float64Array(n), scale: new Float64Array(n), variant: new Uint8Array(n) };
  for (let i = 0; i < n; i++) {
    const p = all[i]!;
    let t = index.get(p.type);
    if (t === undefined) { t = types.length; types.push(p.type); index.set(p.type, t); }
    plan.type[i] = t; plan.x[i] = p.x; plan.y[i] = p.y; plan.z[i] = p.z; plan.rotY[i] = p.rotY; plan.scale[i] = p.scale; plan.variant[i] = variants[i]!;
  }
  return plan;
}

/** The buffers of a plan, for a transfer. */
export function planBuffers(p: PropPlan): ArrayBuffer[] {
  return [p.type.buffer, p.x.buffer, p.y.buffer, p.z.buffer, p.rotY.buffer, p.scale.buffer, p.variant.buffer] as ArrayBuffer[];
}
