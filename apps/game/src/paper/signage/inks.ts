/**
 * The inks of the printed signs, from the project's paper palette (palette.ts): five board colours (the same five the
 * blank signs wore), the bus-stop disc and the place tags; and what the number disc of a stop prints.
 */
import { PALETTE } from '../palette.ts';
import { STEM_EM, layoutBoardText, type Script } from './boardText.ts';
import { canvasMeasure, drawLines, type AtlasItem } from './textAtlas.ts';
import type { SignInks } from './signMaterial.ts';

const CREAM = '#F1E8D2';
const GREEN = '#5C8A4A';
const BRICK_DEEP = PALETTE.brickDeep;

/** Board colours by index (marigold, flag blue, plaster, flag green, deep brick): field, frame band, rivets, letters. */
export const BOARD_INKS: readonly SignInks[] = [
  { field: PALETTE.marigold, border: PALETTE.plaster, rivet: BRICK_DEEP, ink: PALETTE.ink },
  { field: PALETTE.flagBlue, border: PALETTE.plaster, rivet: PALETTE.plaster, ink: CREAM },
  { field: PALETTE.plaster, border: PALETTE.brick, rivet: BRICK_DEEP, ink: BRICK_DEEP },
  { field: GREEN, border: PALETTE.plaster, rivet: PALETTE.plaster, ink: CREAM },
  { field: BRICK_DEEP, border: PALETTE.gilt, rivet: PALETTE.gilt, ink: CREAM },
];
/** The bus stop's disc: flag blue, a cream ring and cream pole, cream numerals. */
export const STOP_INKS: SignInks = { field: PALETTE.flagBlue, border: PALETTE.plaster, rivet: PALETTE.plaster, ink: CREAM };
/** A place tag: plaster card with a brick band and dark letters. */
export const TAG_INKS: SignInks = { field: PALETTE.plaster, border: PALETTE.brick, rivet: PALETTE.brick, ink: PALETTE.ink };

/** Side of a stop's disc card (m). */
export const DISC_M = 0.72;

/** What a stop's disc prints: up to two route numbers, or a little bus when no route is known. */
export function stopItem(id: string, refs: readonly string[]): AtlasItem {
  return {
    key: `stop:${id}`, wM: DISC_M, hM: DISC_M,
    draw(g, ppm) {
      const shown = refs.slice(0, 2);
      if (!shown.length) { drawBus(g, ppm); return; }
      const measure = canvasMeasure(g, ppm);
      const em0 = shown.length === 1 ? 0.3 : 0.2;
      const lines = shown.map((t, i) => {
        const w = measure(t, em0, 'latin');
        const em = Math.min(em0, em0 * (0.36 / Math.max(w, 1e-3)));
        const cy = shown.length === 1 ? DISC_M / 2 : DISC_M / 2 + (i === 0 ? -0.12 : 0.12);
        return { text: t, script: 'latin' as Script, emM: em, cx: DISC_M / 2, cy };
      });
      drawLines(g, lines, ppm);
    },
  };
}

function drawBus(g: CanvasRenderingContext2D, ppm: number): void {
  const s = ppm, cx = (DISC_M / 2) * s, cy = (DISC_M / 2) * s;
  const rr = (x: number, y: number, w: number, h: number, r: number): void => {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  g.fillStyle = '#fff'; rr(cx - 0.21 * s, cy - 0.15 * s, 0.42 * s, 0.26 * s, 0.05 * s); g.fill();
  g.fillStyle = '#000';
  for (let i = 0; i < 3; i++) { rr(cx - 0.17 * s + i * 0.115 * s, cy - 0.1 * s, 0.09 * s, 0.09 * s, 0.015 * s); g.fill(); }
  g.fillRect(cx - 0.21 * s, cy - 0.0 * s + 0.045 * s, 0.42 * s, 0.012 * s);
  g.fillStyle = '#fff';
  for (const dx of [-0.12, 0.12]) { g.beginPath(); g.arc(cx + dx * s, cy + 0.12 * s, 0.045 * s, 0, Math.PI * 2); g.fill(); }
}

export { STEM_EM, layoutBoardText };
