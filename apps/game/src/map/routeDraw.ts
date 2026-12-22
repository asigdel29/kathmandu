import type { MapPalette } from '../ui/mapPaper.ts';
import { worldToMap, type MapView } from './projection.ts';
import type { RouteView } from './route.ts';

/**
 * The route ahead of the player on a map: a marigold line in a thin ink casing, from the player's place on the route to its
 * end. `width` is the marigold stroke in canvas pixels. The caller's clip keeps it inside the print.
 */
export function drawRoute(ctx: CanvasRenderingContext2D, v: MapView, route: RouteView, width: number, pal: MapPalette): void {
  const pts = route.points;
  if (pts.length < 2) return;
  ctx.beginPath();
  const a = worldToMap(v, route.at.x, route.at.z);
  ctx.moveTo(a.px, a.py);
  for (let i = Math.max(1, route.next); i < pts.length; i++) { const p = worldToMap(v, pts[i]!.x, pts[i]!.z); ctx.lineTo(p.px, p.py); }
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.strokeStyle = pal.ink; ctx.lineWidth = width + Math.max(3, width * 0.55); ctx.stroke();
  ctx.strokeStyle = pal.marigold; ctx.lineWidth = width; ctx.stroke();
  ctx.restore();
}
