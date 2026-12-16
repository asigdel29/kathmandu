// The props of a type near a point: only the tiles within reach of the point are read.
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Prop } from '@ktm/schema';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { PaperMaterials } from '../paper/materials.ts';
import { planProps } from '../paper/props/plan.ts';
import { PropsRenderer } from './PropsRenderer.ts';
import type { LoadedTile } from './TileLoader.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

const shrine = (x: number, z: number): Prop => ({ type: 'shrine', x, y: 0, z, rotY: 0, scale: 1 }) as Prop;
/** A tile with shrines at tile-local places. */
function tile(id: string, at: [number, number][]): LoadedTile {
  const props = at.map(([x, z]) => shrine(x, z));
  return { id: id as TileId, props: { props }, propPlan: planProps(props) } as unknown as LoadedTile;
}

describe('PropsRenderer.sites', () => {
  it('gives every prop of a type, and with a point only those of the tiles within reach of it', () => {
    const renderer = new PropsRenderer(new THREE.Scene(), new PaperMaterials(paper));
    const a = tile('x14_y17', [[100, 100], [790, 400]]), b = tile('x15_y17', [[10, 400]]), far = tile('x20_y17', [[400, 400]]);
    for (const t of [a, b, far]) renderer.addTile(t);
    const o = tileOrigin('x14_y17' as TileId);
    expect([...renderer.sites('shrine')]).toHaveLength(4);
    // 20 m from the east edge of the first tile: the tile and its neighbour are read, the far tile is not
    const near = [...renderer.sites('shrine', { x: o.x + 780, z: o.z + 400, r: 70 })];
    expect(near.map((s) => Math.round(s.x - o.x)).sort((p, q) => p - q)).toEqual([100, 790, 810]);
    // a point with nothing in reach
    expect([...renderer.sites('shrine', { x: o.x + 400, z: o.z - 3000, r: 70 })]).toHaveLength(0);
  });
});
