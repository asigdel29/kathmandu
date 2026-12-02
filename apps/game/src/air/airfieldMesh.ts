/**
 * The airfield's printed sheets as plain typed arrays: turf, aprons, taxiways, the runway, its markings and the two
 * numerals, each draped on the terrain by a height function. No renderer and no canvas, so it runs in a worker (the
 * main thread then only wraps the arrays in BufferGeometry) and under test.
 */
import { BASE_ELEVATION_M, heightAt as tileHeight, inGrid, parseTileId, tileId, tileIndexAt, tileOrigin, type TileId } from '@ktm/geo';
import { lettersMesh, outlineMesh, polygonMesh, quadsMesh, ribbonMesh, runwayMarkings, type HeightFn, type Mesh } from './airGeometry.ts';
import { runwayEnds, type TiaData } from './tia.ts';

/** Surface elevation of the aerodrome (metres above sea level): the height used where no terrain tile is loaded yet. */
export const AERODROME_ELEVATION_M = 1338;

/** Lift of each sheet above the terrain, metres (a card's thickness apart): turf, apron, taxiway, runway, markings. */
export const LIFT = { turf: 0.5, apron: 0.7, taxiway: 0.9, runway: 1.1, edge: 1.2, mark: 1.3 };

export interface Sheet { key: string; order: number; pos: Float32Array; uv: Float32Array; idx: Uint32Array; numeral?: number }

/** One loaded terrain tile as the sheets need it: its grid id and its heights (m above sea level). */
export interface TerrainTile { id: TileId; height: Float32Array }

/** The ground height over the airfield, from the loaded tiles: what `streamer.heightAt` answers, minus the base elevation. */
export function terrainHeight(tiles: readonly TerrainTile[]): HeightFn {
  const byIndex = new Map<number, Float32Array>();
  for (const t of tiles) { const { i, j } = parseTileId(t.id); byIndex.set(i * 4096 + j, t.height); }
  return (x, z) => {
    const c = tileIndexAt(x, z);
    let y = AERODROME_ELEVATION_M;
    if (inGrid(c.i, c.j)) {
      const hm = byIndex.get(c.i * 4096 + c.j);
      if (hm) { const o = tileOrigin(tileId(c.i, c.j)); y = tileHeight(hm, x - o.x, z - o.z); }
    }
    return y - BASE_ELEVATION_M;
  };
}

const pack = (m: Mesh, key: string, order: number, numeral?: number): Sheet => ({
  key, order, pos: Float32Array.from(m.pos), uv: Float32Array.from(m.uv), idx: Uint32Array.from(m.idx), ...(numeral === undefined ? {} : { numeral }),
});

/** Every sheet of the airfield on the terrain `h`, in the order they are added to the scene. */
export function buildSheets(d: TiaData, h: HeightFn): Sheet[] {
  const out: Sheet[] = [];
  out.push(pack(polygonMesh(d.aerodrome, h, LIFT.turf, 12), 'turf', 0));
  out.push(pack(outlineMesh(d.aerodrome, 0.5, h, LIFT.turf + 0.02, 10), 'edge', 1));
  for (const a of d.aprons) {
    out.push(pack(polygonMesh(a.ring, h, LIFT.apron, 10), 'apron', 2));
    out.push(pack(outlineMesh(a.ring, 0.3, h, LIFT.apron + 0.04, 8), 'edge', 3));
  }
  // taxiways and stand lead-ins
  for (const t of d.taxiways) {
    out.push(pack(ribbonMesh(t.line, t.width, h, LIFT.taxiway, 10), 'taxiway', 4));
    out.push(pack(ribbonMesh(t.line, 0.45, h, LIFT.mark, 8), 'centreline', 6));
  }
  for (const p of d.parking) out.push(pack(ribbonMesh(p.line, 0.4, h, LIFT.mark, 6), 'centreline', 6));
  // the runway: strip, displaced thresholds, cut edges, markings
  const { a, b } = runwayEnds(d);
  out.push(pack(ribbonMesh([a, b], d.runway.width, h, LIFT.runway, 14), 'runway', 5));
  for (const t of d.runway.thresholds) out.push(pack(ribbonMesh(t, d.runway.width, h, LIFT.runway, 14), 'runway', 5));
  const hw = d.runway.width / 2, tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz), nx = -tz / tl, nz = tx / tl;
  for (const s of [1, -1]) out.push(pack(ribbonMesh([[a[0] + nx * s * hw, a[1] + nz * s * hw], [b[0] + nx * s * hw, b[1] + nz * s * hw]], 0.5, h, LIFT.edge, 14), 'edge', 6));
  const mk = runwayMarkings({ a, b, width: d.runway.width });
  out.push(pack(quadsMesh(mk.centre, h, LIFT.mark), 'line', 7));
  out.push(pack(quadsMesh(mk.edges, h, LIFT.mark), 'line', 7));
  out.push(pack(quadsMesh(mk.bars, h, LIFT.mark), 'line', 7));
  // numerals at each end, read from the approach: "20" at the north end (landing south-west), "02" at the south end
  [[a, 1], [b, -1]].forEach(([end, sign], n) => {
    const e = end as [number, number], s = sign as number, u = 60;
    out.push(pack(lettersMesh(e[0] + (tx / tl) * s * u, e[1] + (tz / tl) * s * u, (tx / tl) * s, (tz / tl) * s, 18, 18, h, LIFT.mark), 'numeral', 8, n));
  });
  return out;
}
