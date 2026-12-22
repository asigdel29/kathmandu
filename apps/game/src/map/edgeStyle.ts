export interface EdgeStyle {
  kind: 'road' | 'path';
  color: string;
  /** stroke width in minimap backing pixels */
  width: number;
  dash: number[];
  /** an ink band drawn under the stroke, wider than it (main roads only) */
  casing?: { color: string; width: number };
}

const FOOT = new Set(['footway', 'path', 'pedestrian', 'track', 'steps']);
const MAJOR = new Set(['motorway', 'trunk', 'primary', 'motorway_link', 'trunk_link', 'primary_link']);
const MID = new Set(['secondary', 'tertiary', 'secondary_link', 'tertiary_link']);

// Printed in ink on the map card: main roads in Newari brick inside an ink casing, the rest in the dark cut-edge brown,
// footpaths dotted in the same brown. The casing and the dots let the classes read apart without colour, and each
// line keeps a 3:1 contrast with the printed ground at night (ui/mapPaper.cvd.test.ts).
const PATH: EdgeStyle = { kind: 'path', color: '#3B2A1F', width: 3, dash: [3, 6] };
const ROAD_MAJOR: EdgeStyle = { kind: 'road', color: '#B0533A', width: 6, dash: [], casing: { color: '#2E2520', width: 10 } };
const ROAD_MID: EdgeStyle = { kind: 'road', color: '#3B2A1F', width: 7, dash: [] };
const ROAD: EdgeStyle = { kind: 'road', color: '#3B2A1F', width: 5, dash: [] };

/** The full width of a stroke: its casing when it has one. */
export const outerWidth = (s: EdgeStyle): number => s.casing?.width ?? s.width;

/** Map stroke for a nav edge by its OSM highway class: foot classes dotted, roads solid ink (main roads brick in an ink casing). Shared objects; do not mutate. */
export function edgeStyle(cls: string): EdgeStyle {
  if (FOOT.has(cls)) return PATH;
  if (MAJOR.has(cls)) return ROAD_MAJOR;
  if (MID.has(cls)) return ROAD_MID;
  return ROAD;
}
