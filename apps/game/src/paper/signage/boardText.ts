/**
 * Where a board's letters go: the layout of one or two printed lines on a board of a given size. Pure (the width of a
 * string is asked of a `measure` function), so the rules are tested without a canvas: letters as big as the board
 * allows, never thinner than the paper spec's line minimum, shrunk to fit the width and, only when they would then be
 * smaller than the minimum, cut short with an ellipsis.
 */

export type Script = 'latin' | 'dev';
export interface TextLine { text: string; script: Script }
export interface PlacedLine { text: string; script: Script; /** Font size in metres of board. */ emM: number; /** Line centre from the board's left and top edges, metres. */ cx: number; cy: number }

/** Latin in Georgia, Devanagari in the system's Devanagari faces: the paper UI's two stacks (docs/paper-spec.md); no font file ships. */
export const FONT_STACK: Record<Script, string> = {
  latin: "Georgia, 'Times New Roman', serif",
  dev: "'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Devanagari Sangam MN', 'Nirmala UI', 'Mukta', 'Lohit Devanagari', sans-serif",
};
export const FONT_WEIGHT = 700;
/** The stem of a bold letter is about this much of its font size. */
export const STEM_EM = 0.11;
/** Letters are never thinner than this much of the board's height (the spec's 2-3 % line minimum). */
export const MIN_STEM_FRACTION = 0.025;

export const PAD_X_M = 0.2, PAD_Y_M = 0.13;
export const EM_MAX_M = 0.42, EM_MIN_M = 0.24;
/** How much vertical room a line of this script needs per metre of font size (Devanagari carries marks above and below). */
export const LINE_FACTOR: Record<Script, number> = { latin: 1.15, dev: 1.45 };
export const ELLIPSIS = '\u2026';

/** The stem of letters of `emM` on a board `boardH` tall, as a fraction of the board's height. */
export const stemFraction = (emM: number, boardH: number): number => (emM * STEM_EM) / boardH;

export type Measure = (text: string, emM: number, script: Script) => number;

/** Cut `text` to at most the characters that fit `maxW` at `emM`, with an ellipsis (at least one character stays). */
export function truncateToFit(text: string, emM: number, script: Script, maxW: number, measure: Measure): string {
  const chars = [...text];
  for (let n = chars.length - 1; n > 1; n--) {
    const t = chars.slice(0, n).join('').trimEnd() + ELLIPSIS;
    if (measure(t, emM, script) <= maxW) return t;
  }
  return chars[0]! + ELLIPSIS;
}

export function layoutBoardText(board: { w: number; h: number }, lines: readonly TextLine[], measure: Measure): PlacedLine[] {
  if (!lines.length) return [];
  const areaW = board.w - 2 * PAD_X_M, areaH = board.h - 2 * PAD_Y_M, slot = areaH / lines.length;
  return lines.map((l, i): PlacedLine => {
    let em = Math.min(EM_MAX_M, slot / LINE_FACTOR[l.script]);
    let text = l.text;
    const w = measure(text, em, l.script);
    if (w > areaW) em *= areaW / w;
    if (em < EM_MIN_M) { em = EM_MIN_M; text = truncateToFit(text, em, l.script, areaW, measure); }
    return { text, script: l.script, emM: em, cx: board.w / 2, cy: PAD_Y_M + slot * (i + 0.5) };
  });
}

/** The lines a board prints, the Devanagari name above the Latin one. */
export function linesOf(b: { name?: string; nameNe?: string }): TextLine[] {
  const out: TextLine[] = [];
  if (b.nameNe) out.push({ text: b.nameNe, script: 'dev' });
  if (b.name) out.push({ text: b.name, script: 'latin' });
  return out;
}

/** Print densities tried for a tile's atlas, pixels per metre of board: the finest that fits is used. Screens show ~60 px/m at the diorama lens. */
export const PRINT_DENSITIES = [96, 80, 64, 48] as const;
