import Flatbush from 'flatbush';
import type { ShopBoard, ShopKind } from '@ktm/schema';
import { BOARD_COLOURS } from '@ktm/schema';
import { pointInRing, type Hash, type NearestRoad, type XZ } from '../build/props.ts';

/** At most one board per this much frontage (m): two boards on one street front are never closer. */
export const FRONTAGE_M = 6;
/** The board hangs above the awnings' mounting line (2.98 m) and flush with the wall. */
export const BOARD_BOTTOM_M = 3.04;
export const BOARD_FLUSH_M = 0.12;
export const BOARD_H_ONE_LINE_M = 0.66;
export const BOARD_H_TWO_LINES_M = 1.0;
export const BOARD_W_MIN_M = 1.7;
export const BOARD_W_MAX_M = 4.6;
/** Margin kept between a board and the ends of its wall (m). */
const WALL_MARGIN_M = 0.25;
/** A shop is snapped to a facade at most this far (m) from where it is mapped. */
export const SNAP_REACH_M = 14;
const MIN_EDGE_M = 2.2;
/** The line of text is about this tall (m) on a one-line board; the runtime fits the real text to the board. */
const EM_ONE_LINE_M = 0.4, EM_TWO_LINES_M = 0.3, ADVANCE_EM = 0.52;

export interface ShopIn { id: string; x: number; z: number; kind: ShopKind; name?: string; nameNe?: string }
export interface FacadeBuilding { id: string; ring: XZ[]; baseY: number; height: number }

const GRAPHEMES = (s: string): number => [...s].length;

/** Board size for a name: wide enough for its longer line (estimated), two lines tall when both scripts exist. */
export function boardSize(name?: string, nameNe?: string): { w: number; h: number } {
  const lines = (name ? 1 : 0) + (nameNe ? 1 : 0);
  const two = lines === 2, em = two ? EM_TWO_LINES_M : EM_ONE_LINE_M;
  const chars = Math.max(name ? GRAPHEMES(name) : 0, nameNe ? GRAPHEMES(nameNe) : 0);
  const w = Math.min(BOARD_W_MAX_M, Math.max(BOARD_W_MIN_M, 0.6 + chars * ADVANCE_EM * em));
  return { w: Math.round(w * 100) / 100, h: two ? BOARD_H_TWO_LINES_M : BOARD_H_ONE_LINE_M };
}

/** Colour index per kind (marigold, flag blue, plaster, flag green, brick): the board's field. */
const KIND_COLOUR: Record<ShopKind, number> = { food: 0, bank: 1, general: 2, pharmacy: 3, craft: 4 };
export function boardColour(kind: ShopKind, id: string, hash: Hash): number {
  return hash(`${id}:board`) < 0.45 ? KIND_COLOUR[kind] : Math.floor(hash(`${id}:board2`) * BOARD_COLOURS) % BOARD_COLOURS;
}

interface Edge { b: number; ax: number; az: number; tx: number; tz: number; nx: number; nz: number; len: number; k: number; roadFacing: boolean }

/** Outward-facing wall edges of the buildings, with whether each one looks at a road. */
function wallEdges(buildings: FacadeBuilding[], nearestRoad: NearestRoad): Edge[] {
  const out: Edge[] = [];
  buildings.forEach((b, bi) => {
    const n = b.ring.length;
    if (n < 3) return;
    for (let k = 0; k < n; k++) {
      const [ax, az] = b.ring[k]!, [bx, bz] = b.ring[(k + 1) % n]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < MIN_EDGE_M) continue;
      const tx = (bx - ax) / len, tz = (bz - az) / len, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      let nx = tz, nz = -tx;
      if (pointInRing([mx + nx * 0.2, mz + nz * 0.2], b.ring)) { nx = -nx; nz = -nz; }
      const road = nearestRoad(mx, mz);
      let roadFacing = false;
      if (road) { const rd = Math.hypot(road[0] - mx, road[1] - mz) || 1; roadFacing = ((road[0] - mx) * nx + (road[1] - mz) * nz) / rd >= 0.5; }
      out.push({ b: bi, ax, az, tx, tz, nx, nz, len, k, roadFacing });
    }
  });
  return out;
}

interface Snap { shop: ShopIn; x: number; z: number; nx: number; nz: number; edge: Edge; w: number; h: number; s: number }

const kindRank: Record<ShopKind, number> = { food: 0, pharmacy: 1, bank: 2, craft: 3, general: 4 };

/**
 * The frontage rule: walk the candidates in priority order and keep one only when no kept board that faces the same
 * way (normals within 60 degrees) lies within `spacing` m of it. Two boards of one street front are therefore never
 * closer than `spacing`; boards round a corner or across a lane face other ways and do not compete.
 */
export function acceptFrontage<T extends { x: number; z: number; nx: number; nz: number }>(ordered: readonly T[], spacing = FRONTAGE_M): T[] {
  const kept: T[] = [];
  const cell = spacing, grid = new Map<string, T[]>();
  const key = (cx: number, cz: number): string => `${cx}:${cz}`;
  for (const c of ordered) {
    const cx = Math.floor(c.x / cell), cz = Math.floor(c.z / cell);
    let clash = false;
    for (let dx = -1; dx <= 1 && !clash; dx++) for (let dz = -1; dz <= 1 && !clash; dz++) {
      for (const a of grid.get(key(cx + dx, cz + dz)) ?? []) {
        if (Math.hypot(a.x - c.x, a.z - c.z) < spacing && a.nx * c.nx + a.nz * c.nz > 0.5) { clash = true; break; }
      }
    }
    if (clash) continue;
    kept.push(c);
    const k = key(cx, cz); const g = grid.get(k); if (g) g.push(c); else grid.set(k, [c]);
  }
  return kept;
}

/**
 * Hangs the named shops on the facades of the tile. Each shop goes to the nearest wall (within SNAP_REACH_M) that
 * looks at a road, or, for a shop mapped inside a building, to the nearest wall; the board is centred on the shop's
 * foot on that wall, kept clear of the wall's ends and of the awning line, and the frontage rule thins neighbours.
 * Input order does not matter: candidates are ranked by what they print, their kind and a hash of their id.
 */
export function placeBoards(shops: readonly ShopIn[], buildings: FacadeBuilding[], nearestRoad: NearestRoad, hash: Hash): ShopBoard[] {
  return placeBoardsWithStats(shops, buildings, nearestRoad, hash).boards;
}

export interface BoardStats { named: number; noWall: number; frontage: number }

export function placeBoardsWithStats(shops: readonly ShopIn[], buildings: FacadeBuilding[], nearestRoad: NearestRoad, hash: Hash): { boards: ShopBoard[]; stats: BoardStats } {
  const stats: BoardStats = { named: shops.filter((s) => s.name || s.nameNe).length, noWall: 0, frontage: 0 };
  if (!shops.length || !buildings.length) { stats.noWall = stats.named; return { boards: [], stats }; }
  const edges = wallEdges(buildings, nearestRoad);
  if (!edges.length) { stats.noWall = stats.named; return { boards: [], stats }; }
  const index = new Flatbush(edges.length);
  for (const e of edges) index.add(Math.min(e.ax, e.ax + e.tx * e.len), Math.min(e.az, e.az + e.tz * e.len), Math.max(e.ax, e.ax + e.tx * e.len), Math.max(e.az, e.az + e.tz * e.len));
  index.finish();

  const snaps: Snap[] = [];
  for (const shop of shops) {
    if (!shop.name && !shop.nameNe) continue;
    const { w: w0, h } = boardSize(shop.name, shop.nameNe);
    let best: { e: Edge; score: number; s: number } | undefined;
    const within = new Map<number, boolean>();
    const isInside = (bi: number): boolean => { let v = within.get(bi); if (v === undefined) within.set(bi, (v = pointInRing([shop.x, shop.z], buildings[bi]!.ring))); return v; };
    for (const ei of index.search(shop.x - SNAP_REACH_M, shop.z - SNAP_REACH_M, shop.x + SNAP_REACH_M, shop.z + SNAP_REACH_M)) {
      const e = edges[ei]!, b = buildings[e.b]!;
      if (b.height < BOARD_BOTTOM_M + h + 0.15) continue;
      const rel = (shop.x - e.ax) * e.tx + (shop.z - e.az) * e.tz;
      const s = Math.min(e.len, Math.max(0, rel));
      const cx = e.ax + e.tx * s, cz = e.az + e.tz * s;
      const d = Math.hypot(shop.x - cx, shop.z - cz);
      if (d > SNAP_REACH_M) continue;
      const isIn = isInside(e.b);
      if (!e.roadFacing && !isIn) continue;
      if (!isIn && (shop.x - cx) * e.nx + (shop.z - cz) * e.nz < -0.3) continue;
      const score = d + (e.roadFacing ? 0 : 6) + (isIn ? 0 : 1.5);
      if (!best || score < best.score - 1e-9 || (Math.abs(score - best.score) <= 1e-9 && e.b * 1000 + e.k < best.e.b * 1000 + best.e.k)) best = { e, score, s: rel };
    }
    if (!best) continue;
    const { e } = best;
    let w = w0;
    if (e.len < w + 2 * WALL_MARGIN_M) w = e.len - 2 * WALL_MARGIN_M;
    if (w < 1.5) continue;
    const s = Math.min(e.len - w / 2 - WALL_MARGIN_M, Math.max(w / 2 + WALL_MARGIN_M, best.s));
    snaps.push({ shop, x: e.ax + e.tx * s + e.nx * BOARD_FLUSH_M, z: e.az + e.tz * s + e.nz * BOARD_FLUSH_M, nx: e.nx, nz: e.nz, edge: e, w: Math.round(w * 100) / 100, h, s });
  }

  snaps.sort((a, b) => {
    const sa = (a.shop.name && a.shop.nameNe ? 0 : 1), sb = (b.shop.name && b.shop.nameNe ? 0 : 1);
    return sa - sb || kindRank[a.shop.kind] - kindRank[b.shop.kind] || hash(a.shop.id) - hash(b.shop.id) || (a.shop.id < b.shop.id ? -1 : 1);
  });
  const kept = acceptFrontage(snaps);
  stats.frontage = snaps.length - kept.length;
  stats.noWall = stats.named - snaps.length;
  const boards = kept.map((c): ShopBoard => ({
    id: c.shop.id, x: round2(c.x), y: round2(buildings[c.edge.b]!.baseY), z: round2(c.z), rotY: round3(Math.atan2(c.nx, c.nz)),
    w: c.w, h: c.h, colour: boardColour(c.shop.kind, c.shop.id, hash), kind: c.shop.kind,
    ...(c.shop.name ? { name: c.shop.name } : {}), ...(c.shop.nameNe ? { nameNe: c.shop.nameNe } : {}),
  }));
  return { boards, stats };
}

const round2 = (v: number): number => Math.round(v * 100) / 100;
const round3 = (v: number): number => Math.round(v * 1000) / 1000;
