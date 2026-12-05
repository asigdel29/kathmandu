/**
 * The paper stock every card is printed on, built the same way on the main thread (the renderer's) and in the print
 * worker (a stand-in renderer): the sheet is a seeded drawing, so both make the same pixels.
 */
import type * as THREE from 'three';
import { paperTextures, type PaperTextures } from './lib/paperkit-3d.js';
import { STOCK } from './palette.ts';

/** Kit values are authored for a 3.6-unit hero; the game's hero is 1.7 m. */
export const UNIT = 1.7 / 3.6;

export function stockTextures(renderer: Pick<THREE.WebGLRenderer, 'capabilities'>): PaperTextures {
  return paperTextures(renderer as THREE.WebGLRenderer, { color: STOCK, unitsPerTile: 6 * UNIT });
}
