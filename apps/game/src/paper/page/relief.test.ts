import { describe, expect, it } from 'vitest';
import { buildRelief, HALO_CELLS, padHeights, prominence, reliefFromData, reliefOf, type ReliefJob } from './contour.ts';
import { computeRelief } from './relief.ts';

const N = 33, CELL = 12.5, BASE = 1300;
/** A hill 90 m high in a 33 x 33 tile, and the same kind of land one tile east, so the prominence has neighbours. */
const land = (shift: number) => {
  const g = new Float32Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) g[r * N + c] = BASE + 6 * Math.sin((c + shift) / 5) + 90 * Math.exp(-(((c + shift - 16) ** 2 + (r - 16) ** 2) / 60));
  return g;
};

function job(flat?: Uint8Array): ReliefJob {
  const height = land(0);
  const neighbours: (Float32Array | undefined)[] = Array.from({ length: 9 }, () => undefined);
  neighbours[5] = land(32); // dc = +1, dr = 0
  return { h: height.map((v) => v - BASE), height, neighbours, flat, n: N, cellM: CELL };
}

describe('relief of a tile in one piece', () => {
  it('is what the prominence and the layers give when worked out step by step', () => {
    const j = job();
    const p = padHeights(j.height, N, (dc, dr) => j.neighbours[(dr + 1) * 3 + (dc + 1)], HALO_CELLS + 1);
    const psi = prominence(p, N);
    const direct = buildRelief(j.h, N, psi, CELL, { around: prominence({ ...p, pad: p.pad - 1 }, N + 2) });
    const piece = reliefOf(j);
    expect(direct.hasHill).toBe(true);
    expect(piece.hasHill).toBe(true);
    expect(piece.layers).toBe(direct.layers);
    expect([piece.kLo, piece.kHi]).toEqual([direct.kLo, direct.kHi]);
    expect(Array.from(piece.pageY)).toEqual(Array.from(direct.pageY));
    expect(Array.from(piece.mesh.positions)).toEqual(Array.from(direct.mesh.positions));
    expect(Array.from(piece.mesh.indices)).toEqual(Array.from(direct.mesh.indices));
  });

  it('gives the same lookup once its data has crossed from a worker', () => {
    const j = job();
    const psi = prominence(padHeights(j.height, N, (dc, dr) => j.neighbours[(dr + 1) * 3 + (dc + 1)]), N);
    const direct = buildRelief(j.h, N, psi, CELL);
    const rebuilt = reliefFromData(j.h, N, CELL, reliefOf(j));
    for (const [x, z] of [[200, 200], [10, 10], [400, 30], [210, 190], [0, 400]] as const) expect(rebuilt.visualY(x, z)).toBe(direct.visualY(x, z));
  });

  it('prints no hill where the ground is flat by decree', () => {
    const flat = new Uint8Array((N + 2) ** 2).fill(1);
    const r = reliefOf(job(flat));
    expect(r.hasHill).toBe(false);
    expect(reliefFromData(job().h, N, CELL, r).visualY(200, 200)).toBeUndefined();
  });

  it('computeRelief falls back to this thread where there is no worker', async () => {
    const r = await computeRelief(job());
    expect(r.hasHill).toBe(true);
    expect(r.layers).toBeGreaterThan(0);
    expect(r.visualY(200, 200)).toBeTypeOf('number');
  });
});
