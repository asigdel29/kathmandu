import { describe, expect, it } from 'vitest';
import { GRID, HEIGHTMAP_N, parseTileId } from '@ktm/geo';
import { gridHeights } from './overview.ts';

describe('gridHeights', () => {
  it('lays the tiles beside each other with north at the top, and fills a tile without heights in a straight line', () => {
    const j = 10, top = (GRID.rows - 1 - j) * (HEIGHTMAP_N - 1), read: string[] = [];
    // one row of tiles on a plane that climbs 1 m each sample to the east and 2 m each to the south, with one tile missing
    const g = gridHeights((id) => {
      const at = parseTileId(id);
      if (at.j !== j || at.i === 20) return undefined;
      read.push(id);
      return Float32Array.from({ length: HEIGHTMAP_N ** 2 }, (_, n) => at.i * 64 + (n % HEIGHTMAP_N) + 2 * (top + Math.floor(n / HEIGHTMAP_N)));
    }, 8);
    let worst = 0;
    for (let r = top / 8; r <= top / 8 + 8; r++) for (let c = 0; c < g.cols; c++) worst = Math.max(worst, Math.abs(g.h[r * g.cols + c]! - (c * 8 + 2 * r * 8)));
    expect(read).toHaveLength(GRID.cols - 1);
    expect(worst).toBeLessThan(0.01);
    expect(g.h.every((v) => Number.isFinite(v))).toBe(true);
  });
});
