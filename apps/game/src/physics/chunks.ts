/** A piece of a triangle mesh with a vertex array of its own (what the physics engine's trimesh takes). */
export interface MeshChunk { vertices: Float32Array; indices: Uint32Array }

/**
 * One piece of building a tile's or a hero's colliders: a few ms of the engine's work, so the caller can hand the thread back between pieces.
 * A piece may return the pieces that follow it (a hero's count is known only once its cards are gathered): they run next, before the pieces after it.
 */
export type BuildStep = () => BuildStep[] | void;

/** Run pieces to the end, in order, each one's follow-ups before the pieces after it. */
export function runSteps(steps: readonly BuildStep[]): void {
  const queue = [...steps];
  while (queue.length) { const more = queue.shift()!(); if (more) queue.unshift(...more); }
}

/** Triangles per piece: a building tile's mesh has some 40,000, and the engine builds a piece's bounding-volume tree in a few ms at this size. */
export const CHUNK_TRIS = 3000;

/**
 * The triangles `first` to `first + count` of an indexed triangle list, with the vertices they use renumbered from 0, in order of first use.
 * `remap` is scratch (one entry per vertex, all -1) and is left all -1 again, so one array serves every piece of a mesh in turn.
 */
export function triangleChunk(positions: Float32Array, indices: Uint32Array, first: number, count: number, remap: Int32Array): MeshChunk {
  const last = Math.min(indices.length / 3, first + count);
  const used: number[] = [];
  const out = new Uint32Array((last - first) * 3);
  for (let i = first * 3, o = 0; i < last * 3; i++, o++) {
    const v = indices[i]!;
    let r = remap[v]!;
    if (r < 0) { r = used.length; remap[v] = r; used.push(v); }
    out[o] = r;
  }
  const vertices = new Float32Array(used.length * 3);
  for (let k = 0; k < used.length; k++) {
    const v = used[k]!;
    vertices[k * 3] = positions[v * 3]!; vertices[k * 3 + 1] = positions[v * 3 + 1]!; vertices[k * 3 + 2] = positions[v * 3 + 2]!;
    remap[v] = -1;
  }
  return { vertices, indices: out };
}

/** The whole triangle list in pieces of at most `maxTris` triangles (see `triangleChunk`). */
export function splitTriangles(positions: Float32Array, indices: Uint32Array, maxTris = CHUNK_TRIS): MeshChunk[] {
  const remap = new Int32Array(positions.length / 3).fill(-1);
  const pieces: MeshChunk[] = [];
  for (let first = 0; first < indices.length / 3; first += maxTris) pieces.push(triangleChunk(positions, indices, first, maxTris, remap));
  return pieces;
}
