/**
 * Test support: a stand-in for the browser canvas, so the paper kit's printing runs under vitest (node). Every 2D context call
 * is accepted and nothing is drawn; sizes, groups and counts are all the landmark tests look at.
 */
import * as THREE from 'three';
import type { PaperTextures } from '../lib/paperkit-3d.js';

function fakeContext(canvas: { width: number; height: number }): CanvasRenderingContext2D {
  const state: Record<string, unknown> = {};
  const noop = () => undefined;
  const handler: ProxyHandler<object> = {
    get(_t, k: string) {
      if (k in state) return state[k];
      if (k === 'canvas') return canvas;
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createConicGradient') return () => ({ addColorStop: noop });
      if (k === 'createPattern') return () => ({ setTransform: noop });
      if (k === 'getImageData' || k === 'createImageData') return (_x: number, _y: number, w?: number, h?: number) => { const W = w ?? canvas.width, H = h ?? canvas.height; return { data: new Uint8ClampedArray(Math.max(1, W * H * 4)), width: W, height: H }; };
      if (k === 'measureText') return () => ({ width: 1 });
      return noop;
    },
    set(_t, k: string, v) { state[k] = v; return true; },
  };
  return new Proxy({}, handler) as unknown as CanvasRenderingContext2D;
}

export function installFakeCanvas(): void {
  const g = globalThis as Record<string, unknown>;
  const make = () => { const c = { width: 1, height: 1, getContext: () => ctx, toDataURL: () => '' } as { width: number; height: number; getContext(): CanvasRenderingContext2D; toDataURL(): string }; const ctx = fakeContext(c); return c; };
  g.document = { createElement: (tag: string) => { if (tag !== 'canvas') throw new Error(`fake document: ${tag}`); return make(); } };
  g.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} ellipse() {} };
  g.DOMMatrix = class { translateSelf() { return this; } rotateSelf() { return this; } scaleSelf() { return this; } translate() { return this; } scale() { return this; } rotate() { return this; } };
}

/** The paper textures a build needs, without a renderer: a sheet canvas and two textures. */
export function fakePaper(): PaperTextures {
  installFakeCanvas();
  const sheet = (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement('canvas');
  const map = new THREE.CanvasTexture(sheet), normalMap = new THREE.CanvasTexture(sheet);
  return { sheet, map, normalMap, unitsPerTile: 6 };
}
