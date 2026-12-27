import { describe, expect, it } from 'vitest';
import { GRID } from './grid.ts';
import { decodeOverviewHeights, encodeOverviewHeights, overviewBlocks, OVERVIEW_COLS, OVERVIEW_ROWS } from './overview.ts';

describe('valley overview layout', () => {
  it('covers every tile of the grid with exactly one block', () => {
    const seen = new Uint8Array(GRID.cols * GRID.rows);
    for (const b of overviewBlocks()) for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) seen[(b.row + r) * GRID.cols + b.i + c]!++;
    expect(seen.every((n) => n === 1)).toBe(true);
  });
  it('gives the heights back to 0.1 m, over the whole range of the valley', () => {
    const h = Float32Array.from({ length: OVERVIEW_COLS * OVERVIEW_ROWS }, (_, n) => 1200 + 1500 * Math.abs(Math.sin(n * 0.37)));
    const back = decodeOverviewHeights(encodeOverviewHeights(h).slice().buffer as ArrayBuffer);
    let worst = 0;
    for (let n = 0; n < h.length; n++) worst = Math.max(worst, Math.abs(back[n]! - h[n]!));
    expect(worst).toBeLessThan(0.051);
  });
  it('refuses a file of another grid', () => {
    expect(() => decodeOverviewHeights(new ArrayBuffer(8))).toThrow('overview heights');
  });
});
