/**
 * The streets round a point, kept between the draws of the minimap. The minimap is drawn fifteen times a second and
 * the player moves a metre or two between two draws: walking the graph's edges and looking both ends of each up by
 * name on every draw is the larger part of the draw. The list is made again when the point has moved by `SLACK_M` or
 * the graph has changed.
 */
import type { GraphEdge, NavGraph } from '../traffic/NavGraph.ts';

/** How far the point may move before the list is made again, m: the list reaches this much further than asked for. */
export const SLACK_M = 60;

/** One street segment: its ends in world metres and the edge it draws. */
export interface Segment { ax: number; az: number; bx: number; bz: number; edge: GraphEdge }

export class NearEdges {
  private list: Segment[] = [];
  private x = Infinity;
  private z = Infinity;
  private r = -1;
  private version = -1;
  /** How many times the list was made (the tests and the frame-time report read it). */
  builds = 0;

  /**
   * The segments with an end within `r` metres of the point on both axes, and some just beyond: the caller's own
   * clip decides what shows.
   */
  around(graph: Pick<NavGraph, 'edgesNear' | 'node' | 'version'>, x: number, z: number, r: number): readonly Segment[] {
    if (graph.version === this.version && r === this.r && Math.abs(x - this.x) <= SLACK_M && Math.abs(z - this.z) <= SLACK_M) return this.list;
    const reach = r + SLACK_M;
    const list: Segment[] = [];
    for (const edge of graph.edgesNear({ x, z }, reach)) {
      if (edge.removed) continue;
      const a = graph.node(edge.from);
      const b = graph.node(edge.to);
      if (!a || !b) continue;
      const aOut = Math.abs(a.x - x) > reach || Math.abs(a.z - z) > reach;
      const bOut = Math.abs(b.x - x) > reach || Math.abs(b.z - z) > reach;
      if (aOut && bOut) continue;
      list.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, edge });
    }
    this.list = list; this.x = x; this.z = z; this.r = r; this.version = graph.version;
    this.builds++;
    return list;
  }
}
