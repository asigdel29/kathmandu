/**
 * The kit's printing, pinned: every card a vehicle, a person, a street prop and a facade prints is hashed (its pixels,
 * its glow and its mean colour) against the hashes the kit printed before any of its speed-ups (`paperkit-2d.golden.json`),
 * so a faster kit is the same kit (docs/paper-spec.md). The canvas rasterises a little differently on each platform, so
 * the hashes are kept by platform (`darwin-arm64`, `linux-x64` for CI). On every platform each card is also printed with
 * the layer bounds off (the kit's passes over the whole card, as before) and must hash the same.
 * `UPDATE_PRINT_GOLDEN=1` writes this platform's hashes again; only do that for a change that is meant to change the
 * printed look, or for a new canvas version.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { VehicleTunings, VehicleType } from '@ktm/schema';
import vehiclesJson from '../../../../../world/vehicles.json';
import { installCanvas } from '../buildings/testing.ts';
import { FACADE_STYLES, paintFacade, paintRoof, ROOF_KINDS } from '../buildings/prints.ts';
import { BUILDERS, variantSeed } from '../props/kinds.ts';
import { buildPuppetTemplate, type PuppetKind } from '../puppet.ts';
import { vehicleTemplate } from '../../vehicles/paperVehicle.ts';
import { paperTextures, type PaperTextures } from './paperkit-3d.js';
import { printCard, setLayerBounds, setPrintHook, type PrintResult } from './paperkit-2d.js';

const GOLDEN = join(dirname(fileURLToPath(import.meta.url)), 'paperkit-2d.golden.json');
const tunings = VehicleTunings.parse(vehiclesJson).vehicles;
const fresh = (): PaperTextures => paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

beforeAll(installCanvas);

function pixelHash(c: AnyCanvas | null, h: number): number {
  if (!c) return Math.imul(h ^ 0x2d, 16777619) >>> 0;
  const d = (c.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, c.width, c.height).data;
  h = Math.imul(h ^ c.width, 16777619) >>> 0; h = Math.imul(h ^ c.height, 16777619) >>> 0;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i]!, 16777619) >>> 0;
  return h;
}

/** The hash of every print `build` makes, in order (count:hash). */
function printsOf(build: () => void): string {
  const out: PrintResult[] = [];
  setPrintHook((pts, opts, draw) => { const r = draw(pts, opts); out.push(r); return r; });
  try { build(); } finally { setPrintHook(null); }
  let h = 2166136261 >>> 0;
  for (const r of out) {
    h = pixelHash(r.canvas, h); h = pixelHash(r.glow, h);
    for (let i = 0; i < r.mean.length; i++) h = Math.imul(h ^ r.mean.charCodeAt(i), 16777619) >>> 0;
  }
  return `${out.length}:${h.toString(16)}`;
}

/** Every build that is pinned, by name. */
function builds(): [string, () => void][] {
  const list: [string, () => void][] = [];
  for (const type of VehicleType.options) for (const v of [0, 1] as const) list.push([`vehicle:${type}:${v}`, () => { vehicleTemplate(type, v, fresh(), tunings[type]); }]);
  for (const kind of ['hero', 'kurta', 'jeans', 'school', 'sari', 'rider'] as PuppetKind[]) for (const bust of [false, true]) list.push([`puppet:${kind}:${bust}`, () => buildPuppetTemplate(kind, fresh(), bust)]);
  for (const type of Object.keys(BUILDERS).sort()) list.push([`prop:${type}`, () => { BUILDERS[type]!.build({ paper: fresh(), seed: variantSeed(type, 0), variant: 0 }); }]);
  for (const style of FACADE_STYLES) list.push([`facade:${style}`, () => { paintFacade(style, 0); }]);
  for (const roof of ROOF_KINDS) list.push([`roof:${roof}`, () => { paintRoof(roof, 0); }]);
  return list;
}

describe('the printed look', () => {
  // the canvas rasterises a little differently on each platform, so the hashes are kept by platform
  const PLATFORM = `${process.platform}-${process.arch}`;

  it('prints every card exactly as the kit did with its layers unbounded (pixels, glow and mean colour)', () => {
    for (const [name, build] of builds()) {
      setLayerBounds(false);
      let whole: string;
      try { whole = printsOf(build); } finally { setLayerBounds(true); }
      expect(printsOf(build), name).toBe(whole);
    }
  }, 600_000);

  it('prints every card exactly as before, on a platform with recorded hashes', () => {
    const now: Record<string, string> = {};
    for (const [name, build] of builds()) now[name] = printsOf(build);
    const file = existsSync(GOLDEN) ? (JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, Record<string, string>>) : {};
    if (process.env.UPDATE_PRINT_GOLDEN) { file[PLATFORM] = now; writeFileSync(GOLDEN, `${JSON.stringify(file, null, 1)}\n`); }
    const was = file[PLATFORM];
    if (!was) { console.warn(`paperkit-2d.golden.json has no hashes for ${PLATFORM}: only the unbounded comparison holds the look here`); return; }
    expect(now).toEqual(was);
  }, 600_000);
});

describe('a layer', () => {
  /** The pixels the kit's drawImage calls touch while `fn` runs: each draw's rectangle, within a rectangle clip when there is one. */
  function composited(fn: () => void): number {
    type Ctx = { drawImage: (...a: unknown[]) => void; rect: (...a: number[]) => void; clip: (...a: unknown[]) => void; save: () => void; restore: () => void; beginPath: () => void };
    const proto = Object.getPrototypeOf((new OffscreenCanvas(1, 1)).getContext('2d')) as Ctx;
    const was = { drawImage: proto.drawImage, rect: proto.rect, clip: proto.clip, save: proto.save, restore: proto.restore, beginPath: proto.beginPath };
    const state = new WeakMap<object, { rect?: number[]; clip?: number[]; stack: (number[] | undefined)[] }>();
    const of = (c: object) => { let s = state.get(c); if (!s) { s = { stack: [] }; state.set(c, s); } return s; };
    let px = 0;
    proto.drawImage = function (this: object, ...a: unknown[]) {
      const img = a[0] as { width: number; height: number };
      let [x, y, w, h] = (a.length >= 9 ? a.slice(5, 9) : a.length === 5 ? a.slice(1, 5) : [a[1], a[2], img.width, img.height]) as [number, number, number, number];
      const c = of(this).clip;
      if (c) { const x1 = Math.min(x + w, c[0]! + c[2]!), y1 = Math.min(y + h, c[1]! + c[3]!); x = Math.max(x, c[0]!); y = Math.max(y, c[1]!); w = Math.max(0, x1 - x); h = Math.max(0, y1 - y); }
      px += w * h;
      return was.drawImage.apply(this, a);
    };
    proto.beginPath = function (this: object) { of(this).rect = undefined; return was.beginPath.call(this); };
    proto.rect = function (this: object, ...a: number[]) { of(this).rect = a; return was.rect.apply(this, a); };
    proto.clip = function (this: object, ...a: unknown[]) { const s = of(this); if (s.rect && a.length === 0) s.clip = s.rect; return was.clip.apply(this, a); };
    proto.save = function (this: object) { const s = of(this); s.stack.push(s.clip); return was.save.call(this); };
    proto.restore = function (this: object) { const s = of(this); s.clip = s.stack.pop(); return was.restore.call(this); };
    try { fn(); } finally { Object.assign(proto, was); }
    return px;
  }

  it('makes its bands and cut edge within the box around what it covers, not over the whole card', () => {
    const W = 8, size = W * 100; // an 800 x 800 px card
    const card: [number, number][] = [[0, 0], [W, 0], [W, W], [0, W]];
    const small = composited(() => printCard(card, { pxPerUnit: 100, tooth: 0, paint: (P) => { P.fill('#c9b28f'); P.layer([[3.9, 3.9], [4.1, 3.9], [4.1, 4.1], [3.9, 4.1]], '#7a3b22', { rim: 0.4, felt: 0.3 }); } }));
    const none = composited(() => printCard(card, { pxPerUnit: 100, tooth: 0, paint: (P) => { P.fill('#c9b28f'); } }));
    // a 20 x 20 px layer with every effect on: the part, its two shade bands, its cut edge and its lip are laid on the
    // card whole (five card-sized draws); the dozen draws that make them stay within the box (they were card-sized too)
    expect(small - none).toBeLessThan(size * size * 5.5);
  });

  it('a layer that covers nothing leaves the card as it was', () => {
    const card: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    const plain = printCard(card, { pxPerUnit: 64, paint: (P) => { P.fill('#c9b28f'); } });
    const empty = printCard(card, { pxPerUnit: 64, paint: (P) => { P.fill('#c9b28f'); P.layer(() => {}, '#7a3b22', { rim: 0.4, felt: 0.3 }); } });
    expect(pixelHash(empty.canvas, 1)).toBe(pixelHash(plain.canvas, 1));
  });
});
