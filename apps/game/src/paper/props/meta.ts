import type { Prop } from '@ktm/schema';

export type PropType = Prop['type'];

/** Per kind: how many seeded variants it has and its design width (m), which sets how far apart twins must stand. */
export interface KindMeta { variants: number; width: number }
export const KIND_META: Partial<Record<PropType, KindMeta>> = {
  tree: { variants: 15, width: 6 },
  streetlight: { variants: 3, width: 1.6 },
  powerpole: { variants: 3, width: 1.8 },
  transformer: { variants: 2, width: 1.8 },
  water_tank: { variants: 3, width: 1.3 },
  rebar: { variants: 3, width: 0.9 },
  rooftop_clutter: { variants: 4, width: 2.4 },
  parapet_pots: { variants: 4, width: 1.9 },
  awning: { variants: 4, width: 2.6 },
  sign: { variants: 5, width: 2 },
  shutter: { variants: 4, width: 2.6 },
  billboard: { variants: 3, width: 6 },
  banner: { variants: 4, width: 6 },
  shrine: { variants: 3, width: 1.8 },
  prayer_flags: { variants: 3, width: 8 },
  vendor_cart: { variants: 4, width: 2.3 },
  parked_bike: { variants: 4, width: 2.2 },
  rubbish_pile: { variants: 4, width: 1.6 },
  puddle: { variants: 4, width: 1.4 },
};

/** Companions of the street's props: pots at a shopfront, tufts at a pole's foot. Not in the tile data: the renderer derives them (dress.ts). */
export const DRESS_META = {
  planter: { variants: 6, width: 0.8 },
  tuft: { variants: 12, width: 0.9 },
  crates: { variants: 4, width: 1.1 },
  bin: { variants: 2, width: 0.7 },
} as const satisfies Record<string, KindMeta>;
export type DressName = keyof typeof DRESS_META;
/** Everything the renderer draws: the tile's prop types and their companions. */
export type KindName = PropType | DressName;
export const ALL_META: Record<string, KindMeta> = { ...KIND_META, ...DRESS_META };

/** Types that are drawn; `taxi_spawn` and `ped_spawn` are markers, and `wires` are not drawn at all (thin lines are banned: poles carry printed insulators). */
export const RENDERED = new Set<PropType>(Object.keys(KIND_META) as PropType[]);

/** The three trees, in variant order: a tree's variant v is species floor(v / 5), seeded look v % 5. */
export const TREE_SPECIES = ['peepal', 'bottlebrush', 'jacaranda'] as const;
export const TREE_SPECIES_WEIGHTS = [0.4, 0.3, 0.3] as const;
export const TREE_VARIANTS_PER_SPECIES = 5;

/** Cheap deterministic hash of a position into [0, 1). */
export function hash2(x: number, z: number, salt = 0): number {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Twins (the same variant of one kind) stand at least this many design widths apart, and never closer than 2 m. */
export const TWIN_WIDTHS = 3;

interface Placed { x: number; z: number; v: number }

/**
 * A variant for every prop: a seeded choice that keeps twins (same kind, same variant) at least `TWIN_WIDTHS` design
 * widths apart where the kind has variants enough to allow it, and otherwise picks the variant whose nearest twin is
 * farthest. Deterministic from the positions and the order, so a tile always dresses the same way.
 */
export function assignVariants(props: readonly { type: string; x: number; z: number }[]): Uint8Array {
  const out = new Uint8Array(props.length);
  const grid = new Map<string, Placed[]>();
  const CELL = 24;
  const key = (type: string, cx: number, cz: number) => `${type}|${cx}|${cz}`;
  for (let i = 0; i < props.length; i++) {
    const p = props[i]!, meta = ALL_META[p.type];
    if (!meta || meta.variants <= 1) continue;
    const reach = Math.max(2, meta.width * TWIN_WIDTHS), n = meta.variants;
    // weighted random order of the variants (trees: by species weight)
    const weight = (v: number) => (p.type === 'tree' ? TREE_SPECIES_WEIGHTS[Math.floor(v / TREE_VARIANTS_PER_SPECIES)]! / TREE_VARIANTS_PER_SPECIES : 1 / n);
    const order = Array.from({ length: n }, (_, v) => v)
      .map((v) => ({ v, k: Math.pow(Math.max(1e-6, hash2(p.x, p.z, v + 1)), 1 / weight(v)) }))
      .sort((a, b) => b.k - a.k).map((o) => o.v);
    // the nearest twin of every variant within reach
    const near = new Array<number>(n).fill(Infinity);
    const cr = Math.ceil(reach / CELL), cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
    for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) {
      const list = grid.get(key(p.type, cx + a, cz + b));
      if (!list) continue;
      for (const q of list) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < near[q.v]!) near[q.v] = d; }
    }
    let best = order.find((v) => near[v]! >= reach);
    if (best === undefined) best = order.reduce((a, v) => (near[v]! > near[a]! ? v : a), order[0]!);
    out[i] = best;
    const k = key(p.type, cx, cz);
    (grid.get(k) ?? grid.set(k, []).get(k)!).push({ x: p.x, z: p.z, v: best });
  }
  return out;
}
