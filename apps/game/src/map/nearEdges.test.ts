/** Checks the kept list of streets near a point: what it holds and when it is made again. */
import { describe, expect, it } from 'vitest';
import type { GraphEdge, GraphNode } from '../traffic/NavGraph.ts';
import { NearEdges, SLACK_M } from './nearEdges.ts';

/** A row of 100 m streets along x, from x = 0. */
function row(n: number) {
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  for (let i = 0; i <= n; i++) nodes.set(`n${i}`, { id: `n${i}`, x: i * 100, z: 0 } as GraphNode);
  for (let i = 0; i < n; i++) edges.push({ from: `n${i}`, to: `n${i + 1}`, removed: false } as GraphEdge);
  let asked = 0;
  const graph = {
    version: 1,
    node: (id: string) => nodes.get(id),
    *edgesNear(): IterableIterator<GraphEdge> { asked++; yield* edges; },
  };
  return { graph, edges, asked: () => asked };
}

describe('NearEdges', () => {
  it('gives the streets with an end in reach and leaves out the far ones', () => {
    const { graph } = row(20);
    const near = new NearEdges().around(graph, 1000, 0, 200);
    const xs = near.map((s) => s.ax);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1000 - 200 - SLACK_M - 100);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1000 + 200 + SLACK_M);
    for (const want of [800, 900, 1000, 1100]) expect(xs).toContain(want);
    expect(xs).not.toContain(0);
  });

  it('keeps the list while the point moves less than the slack, and holds every street the asked reach needs', () => {
    const { graph, asked } = row(20);
    const n = new NearEdges();
    const first = n.around(graph, 1000, 0, 200);
    const again = n.around(graph, 1000 + SLACK_M, 0, 200);
    expect(again).toBe(first);
    expect(asked()).toBe(1);
    // a street whose near end is just in reach of the moved point is in the kept list
    expect(again.some((s) => s.ax === 1200 && s.bx === 1300)).toBe(true);
  });

  it('makes the list again past the slack, on a changed graph and for another reach', () => {
    const { graph } = row(20);
    const n = new NearEdges();
    n.around(graph, 1000, 0, 200);
    n.around(graph, 1000 + SLACK_M + 1, 0, 200);
    expect(n.builds).toBe(2);
    graph.version = 2;
    n.around(graph, 1000 + SLACK_M + 1, 0, 200);
    expect(n.builds).toBe(3);
    n.around(graph, 1000 + SLACK_M + 1, 0, 300);
    expect(n.builds).toBe(4);
  });

  it('leaves out a street whose tile has gone', () => {
    const { graph, edges } = row(4);
    edges[1]!.removed = true;
    const near = new NearEdges().around(graph, 150, 0, 200);
    expect(near.some((s) => s.edge === edges[1])).toBe(false);
    expect(near.some((s) => s.edge === edges[0])).toBe(true);
  });
});
