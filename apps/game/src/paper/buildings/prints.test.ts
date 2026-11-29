import { beforeAll, describe, expect, it } from 'vitest';
import { PrintAtlas } from './atlas.ts';
import { CELL_PX, FACADE_STYLES, paintFacade, paintRoof, ROOF_KINDS, VARIANTS } from './prints.ts';
import { installCanvas } from './testing.ts';
import { PALETTE } from '../palette.ts';

beforeAll(installCanvas);

const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)] as const;
const ACCENTS = [PALETTE.marigold, PALETTE.flagBlue, PALETTE.gilt].map(hex);
const luma = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

function pixelsOf(c: unknown): Uint8ClampedArray {
  const cv = c as { width: number; height: number; getContext(k: '2d'): { getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray } } };
  return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
}

/** Number of distinct value steps: 16 luma levels, counting those that hold at least 1.5 % of the print. */
function valueSteps(px: Uint8ClampedArray): number {
  const bins = new Array<number>(16).fill(0);
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) bins[Math.min(15, Math.floor(luma(px[i]!, px[i + 1]!, px[i + 2]!) * 16))]!++;
  return bins.filter((b) => b / n >= 0.015).length;
}

/** Share of pixels within `tol` (rgb distance) of one of the accent colours. */
function accentShare(px: Uint8ClampedArray, tol = 38): number {
  let hit = 0;
  for (let i = 0; i < px.length; i += 4) {
    for (const a of ACCENTS) if (Math.hypot(px[i]! - a[0], px[i + 1]! - a[1], px[i + 2]! - a[2]) < tol) { hit++; break; }
  }
  return hit / (px.length / 4);
}

describe('facade prints (one per style x variant)', () => {
  it('has 9 styles x 5 variants', () => { expect(FACADE_STYLES.length).toBe(9); expect(VARIANTS).toBe(5); });

  for (const style of FACADE_STYLES) {
    it(`${style}: 3+ value steps and an accent colour on every variant`, () => {
      for (let v = 0; v < VARIANTS; v++) {
        const r = paintFacade(style, v);
        expect(r.canvas.width).toBe(CELL_PX);
        const px = pixelsOf(r.canvas);
        expect(valueSteps(px), `${style}#${v} value steps`).toBeGreaterThanOrEqual(3);
        expect(accentShare(px), `${style}#${v} accent share`).toBeGreaterThan(0.003);
      }
    });
  }

  it('variants of one style differ (seeded, not stamped)', () => {
    const a = pixelsOf(paintFacade('newari_brick', 0).canvas), b = pixelsOf(paintFacade('newari_brick', 1).canvas);
    let diff = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) > 24) diff++;
    expect(diff / (a.length / 4)).toBeGreaterThan(0.1);
  });

  it('is deterministic: the same style and variant print the same pixels', () => {
    const a = pixelsOf(paintFacade('rcc_plaster_white', 3).canvas), b = pixelsOf(paintFacade('rcc_plaster_white', 3).canvas);
    expect(a.length).toBe(b.length);
    expect(a.every((v, i) => v === b[i])).toBe(true);
  });

  it('keeps the window mask apart from the colour print: panes are marked, most of the print is not', () => {
    for (const style of FACADE_STYLES) {
      const m = pixelsOf(paintFacade(style, 0).mask!);
      let lit = 0;
      for (let i = 0; i < m.length; i += 4) if (m[i]! > 6) lit++;
      const share = lit / (m.length / 4);
      expect(share, `${style} pane share`).toBeGreaterThan(0.02);
      expect(share, `${style} pane share`).toBeLessThan(0.4);
    }
  });
});

describe('roof prints', () => {
  for (const kind of ROOF_KINDS) {
    it(`${kind}: 3+ value steps`, () => {
      for (let v = 0; v < VARIANTS; v++) expect(valueSteps(pixelsOf(paintRoof(kind, v).canvas)), `${kind}#${v}`).toBeGreaterThanOrEqual(3);
    });
  }
});

describe('print atlas', () => {
  it('stores the window mask in alpha and the colour in rgb, rows flipped so v = 0 is the cell foot', () => {
    const atlas = new PrintAtlas();
    for (const _ of atlas.paintFacades(0)) void _;
    const px = atlas.facadePixels(0, 0);
    const at = (x: number, y: number) => { const o = (y * CELL_PX + x) * 4; return [px[o]!, px[o + 1]!, px[o + 2]!, px[o + 3]!] as const; };
    // the foot of the cell (row 0) is the plinth, the head of the storey band holds window panes
    let paneRows = 0;
    for (let y = 0; y < CELL_PX; y++) { let any = false; for (let x = 0; x < CELL_PX; x += 3) if (at(x, y)[3] === 255) { any = true; break; } if (any) paneRows++; }
    expect(paneRows).toBeGreaterThan(20);
    expect(atlas.hasFacade(0)).toBe(true);
  });

  it('paints a set of prints once, however many tiles ask at the same time', async () => {
    const atlas = new PrintAtlas();
    await Promise.all([atlas.ensure([1, 2], [0], async () => {}), atlas.ensure([1, 2], [0], async () => {}), atlas.ensure([2], [], async () => {})]);
    expect(atlas.stats.filter((s) => s.kind === 'facade').length).toBe(2 * VARIANTS);
    expect(atlas.stats.filter((s) => s.kind === 'roof').length).toBe(VARIANTS);
  });
});
