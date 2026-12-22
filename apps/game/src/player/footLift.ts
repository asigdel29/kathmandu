/**
 * The ground under a figure's feet: `smooth` the heightfield the walk stands on, `step` the printed contour card's offset over it
 * (the 8 m hill layer drawn there), `surface` the highest landmark walk surface (terrace lid, podium, plinth, stair tread) or
 * undefined where none stands. All heights over BASE_ELEVATION_M.
 */
export interface FootGround { smooth: number; step: number; surface: number | undefined }

/**
 * Metres the figure is drawn above (or below) its physics body: its feet go on the visible top, the higher of the printed card
 * and the landmark surface, while the walk stands it on max(smooth, surface). Off a landmark this is the card step; on a lid
 * the walk already stands on, it is 0; on treads laid under the smooth ground, it takes him down onto them.
 */
export function footLiftAt(g: FootGround): number {
  const card = g.smooth + g.step;
  if (g.surface === undefined) return g.step;
  return Math.max(card, g.surface) - Math.max(g.smooth, g.surface);
}
