import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEIGHTMAP_N } from '@ktm/geo';
import { LabelsFile, Places, ShopsFile, StopsFile, Transit } from '@ktm/schema';
import { HEIGHT_BYTES, readHeight, readOptional } from './tileRead.ts';
import { bytes, finite, forAll, int, jsonText, oneOf, type Rand, text } from '../testing/property.ts';

/** Each property runs 1,000 cases within this budget (docs/quality-bar.md, gap 14). */
const BUDGET_MS = 2000;
const N = HEIGHTMAP_N * HEIGHTMAP_N;

function goodHeights(r: Rand): Float32Array {
  const h = new Float32Array(N);
  const base = 1200 + r() * 1500;
  for (let i = 0; i < N; i++) h[i] = base + (r() - 0.5) * 40;
  return h;
}
const bufOf = (b: Uint8Array): ArrayBuffer => b.slice().buffer;
/** The same floats, bit for bit (a deep equal over 4,225 values costs more than the whole read). */
function expectSame(a: Float32Array, b: Float32Array): void {
  expect(a.length).toBe(b.length);
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length), y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) expect(a[i], `value ${i}`).toBe(b[i]);
}

/** A height file that is not a good one: random bytes, a cut file, a file of the wrong length, or one bad value. */
function badHeight(r: Rand): Uint8Array {
  const good = new Uint8Array(goodHeights(r).buffer);
  switch (int(r, 0, 4)) {
    case 0: return bytes(r, 2 * HEIGHT_BYTES);
    case 1: return good.subarray(0, int(r, 0, HEIGHT_BYTES - 1));
    case 2: { const out = new Uint8Array(HEIGHT_BYTES + int(r, 1, 64)); out.set(good); return out; }
    case 3: { const out = new Uint8Array(HEIGHT_BYTES); for (let i = 0; i < out.length; i++) out[i] = int(r, 0, 255); return out; }
    default: {
      const f = new Float32Array(good.buffer.slice(0));
      f[int(r, 0, N - 1)] = oneOf(r, [NaN, Infinity, -Infinity]);
      return new Uint8Array(f.buffer);
    }
  }
}

describe('readHeight', () => {
  it('reads a good file as it is', () => {
    const run = forAll({ seed: 0x7e1601, cases: 1000 }, goodHeights, (h) => {
      expectSame(readHeight(bufOf(new Uint8Array(h.buffer))), h);
    });
    expect(run.cases).toBe(1000);
  }, BUDGET_MS);

  it('gives 65 x 65 finite heights or a clear error for any bytes, and the next file still reads', () => {
    let refused = 0;
    const next = goodHeights(() => 0.5);
    const run = forAll({ seed: 0x7e1602, cases: 1000 }, badHeight, (b) => {
      let h: Float32Array | undefined;
      try { h = readHeight(bufOf(b)); } catch (e) {
        expect(e).toBeInstanceOf(Error);
        expect((e as Error).message).toMatch(/^height\.f32: /);
        refused++;
      }
      if (h) {
        expect(h.length).toBe(N);
        if (!h.every(Number.isFinite)) expect.fail('a height is not finite');
      }
      expectSame(readHeight(bufOf(new Uint8Array(next.buffer))), next);
    });
    expect(run.cases).toBe(1000);
    expect(refused).toBeGreaterThan(900);
  }, BUDGET_MS);

  it('names the length of a file of the wrong length', () => {
    expect(() => readHeight(new ArrayBuffer(0))).toThrow('height.f32: 0 bytes, expected 16900');
    expect(() => readHeight(new ArrayBuffer(16901))).toThrow('height.f32: 16901 bytes, expected 16900');
    const f = new Float32Array(N); f[70] = NaN;
    expect(() => readHeight(f.buffer)).toThrow('height.f32: value 70 is NaN');
  });
});

// The optional files of a full tile, each with a good example to cut and change.
interface OptionalFile { file: string; parse: (v: unknown) => unknown; good: (r: Rand) => unknown }
const OPTIONAL_FILES: readonly OptionalFile[] = [
  { file: 'shops.json', parse: (v: unknown) => ShopsFile.parse(v), good: (r: Rand) => ({ boards: Array.from({ length: int(r, 1, 4) }, (_, i) => ({ id: `b${i}`, x: finite(r), y: finite(r), z: finite(r), rotY: r() * 6, w: 1 + r(), h: 0.5 + r(), colour: int(r, 0, 3), kind: 'food', name: text(r, 8) || 'Momo' })) }) },
  { file: 'stops.json', parse: (v: unknown) => StopsFile.parse(v), good: (r: Rand) => ({ stops: Array.from({ length: int(r, 1, 4) }, (_, i) => ({ id: `s${i}`, x: finite(r), y: finite(r), z: finite(r), rotY: r(), name: 'Ratna Park', refs: ['1', '23'] })) }) },
  { file: 'labels.json', parse: (v: unknown) => LabelsFile.parse(v), good: (r: Rand) => ({ places: [{ id: 'p1', x: finite(r), z: finite(r), rank: 'tole', name: 'Asan' }], roads: [{ id: 'r1', cls: 'primary', name: 'Kantipath', pts: [[0, 0], [finite(r), finite(r)]] }] }) },
  { file: 'places.json', parse: (v: unknown) => Places.parse(v), good: () => ({ places: [] }) },
  { file: 'transit.json', parse: (v: unknown) => Transit.parse(v), good: () => ({ routes: [] }) },
];

/** One optional file and a bad body for it: random bytes, a cut file, or a good file with one value changed. */
function badOptional(r: Rand): { file: string; parse: (v: unknown) => unknown; body: string } {
  const f = oneOf(r, OPTIONAL_FILES);
  const good = JSON.stringify(f.good(r));
  let body: string;
  switch (int(r, 0, 2)) {
    case 0: body = new TextDecoder().decode(bytes(r, 200)); break;
    case 1: body = good.slice(0, int(r, 0, good.length - 1)); break;
    default: {
      // change one value: a number, a string or a bracket replaced by random JSON text
      const at = [...good.matchAll(/-?\d[\d.eE+-]*|"[^"]*"|[[\]{}]/g)];
      const m = oneOf(r, at);
      body = good.slice(0, m.index) + jsonText(r, 2) + good.slice(m.index + m[0].length);
    }
  }
  return { file: f.file, parse: f.parse, body };
}

describe('readOptional', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
  afterEach(() => { warn.mockRestore(); });

  it('reads a good file', () => {
    const run = forAll({ seed: 0x7e1603, cases: 1000 }, (r) => { const f = oneOf(r, OPTIONAL_FILES); return { f, v: f.good(r) }; }, ({ f, v }) => {
      expect(readOptional(`x14_y17 ${f.file}`, JSON.stringify(v), f.parse)).toEqual(f.parse(v));
    });
    expect(run.cases).toBe(1000);
    expect(warn).not.toHaveBeenCalled();
  }, BUDGET_MS);

  it('gives undefined or a valid file for any body, warns with the file name, and the next file still reads', () => {
    let refused = 0;
    const next = { boards: [{ id: 'b', x: 1, y: 2, z: 3, rotY: 0, w: 1, h: 1, colour: 0, kind: 'food', name: 'Momo' }] };
    const run = forAll({ seed: 0x7e1604, cases: 1000 }, badOptional, ({ file, parse, body }) => {
      warn.mockClear();
      let v: unknown;
      expect(() => { v = readOptional(`x14_y17 ${file}`, body, parse); }).not.toThrow();
      if (v === undefined) {
        refused++;
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0]![0])).toContain(`x14_y17 ${file}`);
      } else expect(parse(JSON.parse(JSON.stringify(v)))).toEqual(v);
      expect(readOptional('x14_y18 shops.json', JSON.stringify(next), (x) => ShopsFile.parse(x))).toEqual(next);
    });
    expect(run.cases).toBe(1000);
    expect(refused).toBeGreaterThan(500);
  }, BUDGET_MS);
});
