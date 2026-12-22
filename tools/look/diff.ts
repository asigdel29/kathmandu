/**
 * The look gate's frame diff: each gate frame against the stored reference of the same CI platform.
 *
 * Both frames are box-filtered 4x down (1920x1080 to 480x270) before they are compared: a software renderer's noise is
 * single pixels and edge steps, and a block average takes it under the threshold, while a moved shadow, a lost print or
 * a shifted mood covers whole blocks. The per-pixel distance is the YIQ colour delta (luma weighted most, as the eye
 * does), scaled to 0..1. A pixel is "changed" when its delta is over `DIFF_THRESHOLD`.
 *
 * Two numbers per frame: the share of changed pixels and the mean absolute luma difference. A frame fails when either is
 * over `DIFF_LIMIT`. The measured noise between two runs of one commit is in docs/runbooks/look.md.
 *
 * PNG reading and writing is here too (8-bit, not interlaced: what the browser and Pillow write), so the gate needs
 * no image package.
 */
import { readFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import type { DiffCell } from './gates.ts';

export interface Image { width: number; height: number; /** RGBA, 8 bit, row by row */ data: Uint8Array }

/** Frames and references are compared at 1/REF_SCALE of the capture size; references are stored at that size. */
export const REF_SCALE = 4;
/** YIQ delta (0..1) over which a pixel counts as changed; 0.1 is a just-visible change on flat paper. */
export const DIFF_THRESHOLD = 0.1;

export interface DiffLimit { /** % of pixels over the threshold */ changedPct: number; /** mean |luma difference|, 0..1 */ mad: number }
/**
 * The limit for every frame. The measured noise between runs on the CI runner is 0 (docs/runbooks/look.md); 0.1 % is
 * about 130 pixels of the 480x270 frame (a block of 45x45 px at full size: one lost print, a moved shadow), and 0.004
 * is one grey level over the whole frame.
 */
export const DIFF_LIMIT: DiffLimit = { changedPct: 0.1, mad: 0.004 };

export interface DiffResult { changed: number; changedPct: number; mad: number; maxDelta: number }
export interface DiffMap extends DiffResult { /** the YIQ delta of every pixel, 0..1 */ delta: Float32Array }

const MAX_YIQ = 35215;
const luma = (r: number, g: number, b: number) => r * 0.29889531 + g * 0.58662247 + b * 0.11448223;

/** Compare two frames of one size pixel by pixel. */
export function diffImages(a: Image, b: Image, threshold = DIFF_THRESHOLD): DiffMap {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`diff: size ${a.width}x${a.height} against ${b.width}x${b.height}`);
  const n = a.width * a.height, delta = new Float32Array(n);
  let changed = 0, lumaSum = 0, maxDelta = 0;
  for (let p = 0; p < n; p++) {
    const k = p * 4;
    const r1 = a.data[k]!, g1 = a.data[k + 1]!, b1 = a.data[k + 2]!, r2 = b.data[k]!, g2 = b.data[k + 1]!, b2 = b.data[k + 2]!;
    const dy = luma(r1, g1, b1) - luma(r2, g2, b2);
    const di = (r1 - r2) * 0.59597799 - (g1 - g2) * 0.2741761 - (b1 - b2) * 0.32180189;
    const dq = (r1 - r2) * 0.21147017 - (g1 - g2) * 0.52261711 + (b1 - b2) * 0.31114694;
    const d = Math.sqrt((0.5053 * dy * dy + 0.299 * di * di + 0.1957 * dq * dq) / MAX_YIQ);
    delta[p] = d;
    lumaSum += Math.abs(dy);
    if (d > threshold) changed++;
    if (d > maxDelta) maxDelta = d;
  }
  return { changed, changedPct: (changed / n) * 100, mad: lumaSum / n / 255, maxDelta, delta };
}

/** Box filter by an integer factor (the remainder rows and columns are dropped). */
export function downscale(img: Image, f: number): Image {
  const width = Math.floor(img.width / f), height = Math.floor(img.height / f), data = new Uint8Array(width * height * 4);
  const sum = new Float64Array(4), area = f * f;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    sum.fill(0);
    for (let j = 0; j < f; j++) {
      let k = ((y * f + j) * img.width + x * f) * 4;
      for (let i = 0; i < f; i++, k += 4) for (let c = 0; c < 4; c++) sum[c]! += img.data[k + c]!;
    }
    const o = (y * width + x) * 4;
    for (let c = 0; c < 4; c++) data[o + c] = Math.round(sum[c]! / area);
  }
  return { width, height, data };
}

/** Reference | frame | change: unchanged pixels pale grey, changed pixels red (darker red = smaller change). */
export function diffPicture(ref: Image, frame: Image, d: DiffMap, threshold = DIFF_THRESHOLD): Image {
  const w = ref.width, h = ref.height, W = w * 3, data = new Uint8Array(W * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, p = y * w + x;
    data.set(ref.data.subarray(s, s + 3), (y * W + x) * 4);
    data.set(frame.data.subarray(s, s + 3), (y * W + w + x) * 4);
    const o = (y * W + 2 * w + x) * 4, dv = d.delta[p]!;
    if (dv > threshold) {
      const g = Math.round(60 * (1 - Math.min(1, dv)));
      data.set([255, g, g], o);
    } else {
      const v = Math.round(255 - (255 - luma(frame.data[s]!, frame.data[s + 1]!, frame.data[s + 2]!)) * 0.35);
      data.set([v, v, v], o);
    }
    data[(y * W + x) * 4 + 3] = data[(y * W + w + x) * 4 + 3] = data[o + 3] = 255;
  }
  return { width: W, height: h, data };
}

export interface DiffVerdict { result: 'PASS' | 'WARN' | 'FAIL'; note: string }

const pct = (v: number) => `${v.toFixed(2)} %`;

/** PASS inside the limit, FAIL over it; `accept` (a pull request with the `paper` label) turns the FAIL into a WARN. */
export function judgeDiff(r: DiffResult, limit: DiffLimit, opts: { accept?: boolean } = {}): DiffVerdict {
  const over = [
    r.changedPct > limit.changedPct ? `changed ${pct(r.changedPct)} > ${pct(limit.changedPct)}` : '',
    r.mad > limit.mad ? `mean ${r.mad.toFixed(4)} > ${limit.mad}` : '',
  ].filter(Boolean);
  if (!over.length) return { result: 'PASS', note: '-' };
  if (opts.accept) return { result: 'WARN', note: `${over.join(', ')} (paper label: the review accepts the new frame)` };
  return { result: 'FAIL', note: over.join(', ') };
}

/** The reference folder name: operating system and GL backend (`linux-swiftshader` on the CI runner). */
export function platformKey(os: string, chromeArgs: string): string {
  return `${os}-${/--use-angle=(\w+)/.exec(chromeArgs)?.[1] ?? 'default'}`;
}

/**
 * One gate frame (full size) against its stored reference (already at 1/REF_SCALE). Returns the report cell, the
 * frame at reference size (the new reference when the change is accepted) and the reference | frame | change picture.
 */
export function compareWithReference(frame: Image, ref: Image | undefined, opts: { limit?: DiffLimit; accept?: boolean } = {}): { cell: DiffCell; small: Image; picture?: Image } {
  const small = downscale(frame, REF_SCALE);
  if (!ref) return { cell: { result: 'WARN', note: 'no baseline: no stored reference for this frame and platform' }, small };
  if (ref.width !== small.width || ref.height !== small.height) {
    return { cell: { result: 'FAIL', note: `reference is ${ref.width}x${ref.height}, the frame ${small.width}x${small.height} at 1/${REF_SCALE}: refresh the references` }, small };
  }
  const d = diffImages(ref, small);
  const v = judgeDiff(d, opts.limit ?? DIFF_LIMIT, { accept: opts.accept });
  return { cell: { ...v, changedPct: d.changedPct, mad: d.mad }, small, picture: diffPicture(ref, small, d) };
}

// ---- PNG ----

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function decodePng(buf: Uint8Array): Image {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (!SIG.every((v, i) => b[i] === v)) throw new Error('png: not a PNG file');
  let width = 0, height = 0, type = -1, pos = 8;
  const idat: Buffer[] = [];
  while (pos < b.length) {
    const len = b.readUInt32BE(pos), name = b.toString('latin1', pos + 4, pos + 8), body = b.subarray(pos + 8, pos + 8 + len);
    if (name === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); type = body[9]!;
      if (body[8] !== 8 || body[12] !== 0 || !CHANNELS[type]) throw new Error(`png: only 8-bit, not interlaced, grey/RGB(A) files (depth ${body[8]}, type ${type}, interlace ${body[12]})`);
    } else if (name === 'IDAT') idat.push(body);
    else if (name === 'IEND') break;
    pos += 12 + len;
  }
  const ch = CHANNELS[type]!, stride = width * ch, raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)]!, src = y * (stride + 1) + 1, row = y * stride, up = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[row + x - ch]! : 0, u = y ? px[up + x]! : 0, c = x >= ch && y ? px[up + x - ch]! : 0;
      let pred = 0;
      if (ft === 1) pred = a;
      else if (ft === 2) pred = u;
      else if (ft === 3) pred = (a + u) >> 1;
      else if (ft === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[row + x] = (raw[src + x]! + pred) & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const s = p * ch, o = p * 4;
    if (ch <= 2) { data[o] = data[o + 1] = data[o + 2] = px[s]!; data[o + 3] = ch === 2 ? px[s + 1]! : 255; }
    else { data[o] = px[s]!; data[o + 1] = px[s + 1]!; data[o + 2] = px[s + 2]!; data[o + 3] = ch === 4 ? px[s + 3]! : 255; }
  }
  return { width, height, data };
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const v of bytes) c = CRC[(c ^ v) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(name: string, body: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(name, 4, 'latin1');
  out.set(body, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

/** RGB when every pixel is opaque, else RGBA; every row with the Sub filter. */
export function encodePng(img: Image): Buffer {
  let opaque = true;
  for (let p = 3; p < img.data.length; p += 4) if (img.data[p] !== 255) { opaque = false; break; }
  const ch = opaque ? 3 : 4, stride = img.width * ch, raw = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) {
    raw[y * (stride + 1)] = 1;
    for (let x = 0; x < img.width; x++) for (let c = 0; c < ch; c++) {
      const v = img.data[(y * img.width + x) * 4 + c]!, left = x ? img.data[(y * img.width + x - 1) * 4 + c]! : 0;
      raw[y * (stride + 1) + 1 + x * ch + c] = (v - left) & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0); ihdr.writeUInt32BE(img.height, 4); ihdr.set([8, opaque ? 2 : 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from(SIG), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]);
}

export const readPng = (path: string): Image => decodePng(readFileSync(path));
