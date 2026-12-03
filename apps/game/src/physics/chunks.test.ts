import { describe, expect, it } from 'vitest';
import { splitTriangles, triangleChunk } from './chunks.ts';

/** A strip of n triangles over n + 2 vertices; vertex i sits at (i, i * 2, i * 3). */
function strip(n: number): { positions: Float32Array; indices: Uint32Array } {
  const positions = new Float32Array((n + 2) * 3);
  for (let i = 0; i < n + 2; i++) positions.set([i, i * 2, i * 3], i * 3);
  const indices = new Uint32Array(n * 3);
  for (let t = 0; t < n; t++) indices.set([t, t + 1, t + 2], t * 3);
  return { positions, indices };
}

/** The triangles of a piece as corner coordinates: what the piece draws, whatever its numbering. */
const corners = (c: { vertices: Float32Array; indices: Uint32Array }): string[] => {
  const out: string[] = [];
  for (let t = 0; t < c.indices.length; t += 3) out.push([0, 1, 2].map((k) => [...c.vertices.subarray(c.indices[t + k]! * 3, c.indices[t + k]! * 3 + 3)].join(',')).join(' '));
  return out;
};

describe('splitTriangles', () => {
  it('covers every triangle once, in order, whatever the piece size', () => {
    const { positions, indices } = strip(23);
    const whole = corners({ vertices: positions, indices });
    for (const size of [1, 4, 5, 23, 24, 1000]) {
      const pieces = splitTriangles(positions, indices, size);
      expect(pieces).toHaveLength(Math.ceil(23 / size));
      expect(pieces.flatMap(corners)).toEqual(whole);
      for (const p of pieces) expect(p.indices.length / 3).toBeLessThanOrEqual(size);
    }
  });

  it('gives each piece only the vertices it uses, numbered from 0', () => {
    const { positions, indices } = strip(10);
    const [a, b] = splitTriangles(positions, indices, 5);
    expect(a!.vertices.length / 3).toBe(7);
    expect(b!.vertices.length / 3).toBe(7);
    expect(Math.max(...a!.indices)).toBe(6);
    expect(Math.min(...b!.indices)).toBe(0);
  });

  it('leaves its scratch table clean, so one table serves every piece', () => {
    const { positions, indices } = strip(9);
    const remap = new Int32Array(positions.length / 3).fill(-1);
    triangleChunk(positions, indices, 0, 4, remap);
    expect([...remap].every((r) => r === -1)).toBe(true);
    expect(corners(triangleChunk(positions, indices, 4, 100, remap))).toEqual(corners({ vertices: positions, indices }).slice(4));
  });

  it('shares a vertex used twice in a piece and copies it into each piece that needs it', () => {
    // two triangles on a shared edge, split one per piece: the edge's two vertices appear in both
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    const indices = new Uint32Array([0, 1, 2, 2, 1, 3]);
    const pieces = splitTriangles(positions, indices, 1);
    expect(pieces.map((p) => p.vertices.length / 3)).toEqual([3, 3]);
    expect(splitTriangles(positions, indices, 2)[0]!.vertices.length / 3).toBe(4);
  });

  it('has no pieces for no triangles', () => {
    expect(splitTriangles(new Float32Array(0), new Uint32Array(0))).toEqual([]);
  });
});
