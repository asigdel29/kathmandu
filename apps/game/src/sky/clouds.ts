/**
 * Cut-paper clouds for the sky card: flat cards with a flat bottom and a scalloped top, each of three layers (a cut edge
 * a hair larger, a shaded card behind, the lit card in front), placed on the dome by azimuth and elevation. Pure geometry:
 * `buildClouds` returns the arrays the backdrop turns into one draw call. A cloud's `rank` says how much cloud cover it
 * takes to show it, so cover 0 shows none, a clear day's few, cover 1 all.
 */

export interface CloudDeck {
  /** angular offsets (radians) of each vertex from its cloud's centre direction: x along the horizon, y up */
  local: Float32Array;
  /** per vertex: azimuth (radians clockwise from north), elevation (radians), rank 0..1 */
  place: Float32Array;
  /** per vertex: 0 the cut edge, 1 the shaded card, 2 the lit card */
  layer: Float32Array;
  vertices: number;
  clouds: number;
}

/** A small deterministic generator, so the same sky comes back every time. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The top profile of one cloud: x in [-w, w] and the height of its scalloped top, from 5-7 circular lobes. */
export function cloudProfile(rand: () => number, width: number, steps = 36): { x: number; h: number }[] {
  const lobes = 5 + Math.floor(rand() * 3);
  const L: { cx: number; r: number }[] = [];
  for (let i = 0; i < lobes; i++) {
    const t = lobes === 1 ? 0.5 : i / (lobes - 1);
    const big = 1 - Math.abs(t - 0.45) * 1.4; // the middle lobes stand highest
    L.push({ cx: (t * 2 - 1) * width * 0.78, r: width * (0.16 + 0.2 * Math.max(0.15, big)) * (0.85 + rand() * 0.3) });
  }
  const out: { x: number; h: number }[] = [];
  for (let k = 0; k <= steps; k++) {
    const x = -width + (2 * width * k) / steps;
    let h = 0;
    for (const l of L) { const d = x - l.cx; if (Math.abs(d) < l.r) h = Math.max(h, Math.sqrt(l.r * l.r - d * d) * 0.82 + l.r * 0.12); }
    out.push({ x, h });
  }
  // the ends come down to the baseline
  out[0]!.h = 0; out[out.length - 1]!.h = 0;
  return out;
}

export function buildClouds(count = 14, seed = 7): CloudDeck {
  const rand = rng(seed);
  const local: number[] = [], place: number[] = [], layer: number[] = [];
  // ranks: a clear day's first few clouds sit at low ranks, the rest fill in with the cover
  const order = Array.from({ length: count }, (_, i) => i).sort(() => rand() - 0.5);
  for (let c = 0; c < count; c++) {
    const az = ((c + rand() * 0.8) / count) * Math.PI * 2;
    const el = ((5 + rand() * 30) * Math.PI) / 180;
    const w = ((8 + rand() * 11) * Math.PI) / 180 * (1.15 - el * 0.6); // wider near the horizon
    const rank = (order[c]! + 0.5) / count;
    const profile = cloudProfile(rand, w);
    const strip = (dx: number, dy: number, grow: number, lay: number) => {
      for (let k = 0; k + 1 < profile.length; k++) {
        const a = profile[k]!, b = profile[k + 1]!;
        const quad: [number, number][] = [[a.x * grow + dx, dy], [a.x * grow + dx, a.h * grow + dy], [b.x * grow + dx, b.h * grow + dy], [a.x * grow + dx, dy], [b.x * grow + dx, b.h * grow + dy], [b.x * grow + dx, dy]];
        for (const [x, y] of quad) { local.push(x, y); place.push(az, el, rank); layer.push(lay); }
      }
    };
    const th = w * 0.03;
    strip(0, -th * 0.9, 1.05, 0);              // the cut edge: a hair larger all round
    strip(th * 1.6, -th * 0.4, 1.0, 1);        // the shaded card a little lower and to the shade side
    strip(0, 0, 0.97, 2);                      // the lit card in front
  }
  return { local: new Float32Array(local), place: new Float32Array(place), layer: new Float32Array(layer), vertices: layer.length, clouds: count };
}
