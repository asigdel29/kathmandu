import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { palette } from '../ui/mapPaper.ts';
import { drawRoute } from './routeDraw.ts';

const rgb = (ctx: { getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray } }, x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];

describe('drawRoute', () => {
  it('draws the part of the route ahead of the player as a marigold line in an ink casing', () => {
    const c = createCanvas(200, 200); const ctx = c.getContext('2d');
    const view = { cx: 0, cz: 0, pxPerM: 1, width: 200, height: 200 };
    // an L from the player at (-60, 0) east to (40, 0), then south to (40, 60); the player is already 20 m along
    const route = { points: [{ x: -80, z: 0 }, { x: 40, z: 0 }, { x: 40, z: 60 }], next: 1, at: { x: -60, z: 0 } };
    drawRoute(ctx as unknown as CanvasRenderingContext2D, view, route, 8, palette('day'));
    expect(rgb(ctx, 100, 100)).toEqual([0xe8, 0x90, 0x2b]); // on the line
    expect(rgb(ctx, 140, 140)).toEqual([0xe8, 0x90, 0x2b]); // after the corner
    const casing = rgb(ctx, 100, 100 - 5);
    expect(casing[0]!).toBeLessThan(120); // the dark edge beside it
    expect(ctx.getImageData(100, 120, 1, 1).data[3]).toBe(0); // off the line: nothing
    expect(ctx.getImageData(25, 100, 1, 1).data[3]).toBe(0); // behind the player: nothing
  });
});
