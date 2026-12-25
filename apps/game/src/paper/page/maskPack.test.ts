// A packed mask gives the renderer the same texels, and holds no unpacked copy.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { packMask, unpackMask } from './maskPack.ts';
import { maskTexture } from './tilePage.ts';

/** Canvas pixels of a `size` mask: a full-red left half, a green dot, nothing else. */
function pixels(size: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size / 2; x++) px[(y * size + x) * 4] = 255;
  px[(size * size - 1) * 4 + 1] = 128;
  return px;
}

it('keeps red and green in two bytes, or three channels as RGB5_A1, through the runs', () => {
  const size = 300, px = pixels(size); // the last runs are longer than one 16-bit length
  const two = unpackMask(packMask(px, size, true));
  const three = unpackMask(packMask(px, size, false));
  for (const i of [0, size / 2 - 1, size / 2, size * size - 1]) {
    expect(two[i]).toBe(px[i * 4]! | (px[i * 4 + 1]! << 8));
    expect(three[i]).toBe(((Math.round(px[i * 4]! * 31 / 255)) << 11) | (Math.round(px[i * 4 + 1]! * 31 / 255) << 6) | 1);
  }
  expect(unpackMask(packMask(new Uint8ClampedArray(size * size * 4), size, true)).every((v) => v === 0)).toBe(true);
});

it('unpacks when the renderer reads the data, a new copy each time', () => {
  const t = maskTexture(packMask(pixels(8), 8, true), THREE.RGFormat);
  const image = t.image as { width: number; data: Uint8Array };
  expect(image.width).toBe(8);
  expect([...image.data.slice(0, 2)]).toEqual([255, 0]);
  expect(image.data).not.toBe(image.data);
});
