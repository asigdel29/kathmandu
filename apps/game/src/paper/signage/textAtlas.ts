/**
 * A tile's text atlas: the names of its shop boards, the numbers of its bus-stop discs and its place tags printed as
 * white ink on black into one single-channel texture, one rectangle per item, packed by shelf.ts. Built in slices
 * (a few milliseconds per frame, `step`), cached per tile by the caller, one upload at the end. The shader reads the
 * ink coverage and lays the board's field, frame and the letters' lip and shadow around it.
 */
import * as THREE from 'three';
import { fitAtlas, type Size } from './shelf.ts';
import { FONT_STACK, FONT_WEIGHT, PRINT_DENSITIES, layoutBoardText, linesOf, type PlacedLine, type Script } from './boardText.ts';

/** A thing with letters on it: a board of `wM` x `hM` metres (a tag is a board drawn larger), a stop's disc. */
export interface AtlasItem {
  key: string; wM: number; hM: number;
  /** Draw white ink into a canvas whose origin is the item's top-left corner; `ppm` is pixels per metre. */
  draw(g: CanvasRenderingContext2D, ppm: number): void;
}

/** Uv rectangle of one item in the atlas: u0, v0 (top, measured downward), du, dv. */
export type AtlasRect = [number, number, number, number];

export interface TextAtlas {
  texture: THREE.DataTexture;
  width: number; height: number; ppm: number;
  rects: Map<string, AtlasRect>;
  /** Items that did not fit even at the lowest density (kept out of the world). */
  dropped: string[];
  bytes: number;
  dispose(): void;
}

/** Where the baseline sits below a line's centre, as a share of its font size: caps centre on the line; Devanagari's headline sits higher. */
const BASELINE: Record<Script, number> = { latin: 0.35, dev: 0.3 };

/** Draw the placed lines of a board. */
export function drawLines(g: CanvasRenderingContext2D, lines: readonly PlacedLine[], ppm: number): void {
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (const l of lines) {
    g.font = `${FONT_WEIGHT} ${(l.emM * ppm).toFixed(1)}px ${FONT_STACK[l.script]}`;
    g.fillText(l.text, l.cx * ppm, (l.cy + BASELINE[l.script] * l.emM) * ppm);
  }
}

/** The measure the layout asks: a string's width in metres of board at a font size, through the canvas. */
export function canvasMeasure(g: CanvasRenderingContext2D, ppm: number): (text: string, emM: number, script: Script) => number {
  return (text, emM, script) => { g.font = `${FONT_WEIGHT} ${(emM * ppm).toFixed(1)}px ${FONT_STACK[script]}`; return g.measureText(text).width / ppm; };
}

/** A board's item: its name(s), laid out to fit. */
export function boardItem(b: { id: string; w: number; h: number; name?: string; nameNe?: string }, scale = 1): AtlasItem {
  return {
    key: b.id, wM: b.w / scale, hM: b.h / scale,
    draw(g, ppm) { drawLines(g, layoutBoardText({ w: b.w / scale, h: b.h / scale }, linesOf(b), canvasMeasure(g, ppm)), ppm); },
  };
}

const GUTTER_PX = 3;
const MAX_PIXELS = 4096 * 2048;

interface Plan { ppm: number; width: number; height: number; items: AtlasItem[]; rects: { x: number; y: number; w: number; h: number }[]; dropped: string[] }

/** Choose the finest print density at which every item fits within the pixel budget; drop the tail only at the lowest. */
export function planAtlas(items: readonly AtlasItem[], densities: readonly number[] = PRINT_DENSITIES): Plan {
  const sizeAt = (ppm: number): Size[] => items.map((it) => ({ w: Math.max(4, Math.ceil(it.wM * ppm)), h: Math.max(4, Math.ceil(it.hM * ppm)) }));
  for (const ppm of densities) {
    const p = fitAtlas(sizeAt(ppm), { maxSide: 4096, gutter: GUTTER_PX });
    if (p && p.width * p.height <= MAX_PIXELS) return { ppm, width: p.width, height: p.height, items: [...items], rects: p.rects, dropped: [] };
  }
  const ppm = densities[densities.length - 1]!;
  let keep = items.length;
  while (keep > 0) {
    keep = Math.floor(keep * 0.85);
    const p = fitAtlas(sizeAt(ppm).slice(0, keep), { maxSide: 4096, gutter: GUTTER_PX });
    if (p && p.width * p.height <= MAX_PIXELS) return { ppm, width: p.width, height: p.height, items: items.slice(0, keep), rects: p.rects, dropped: items.slice(keep).map((i) => i.key) };
  }
  return { ppm, width: 8, height: 8, items: [], rects: [], dropped: items.map((i) => i.key) };
}

/** Builds an atlas a slice at a time: `step(budgetMs)` draws and reads back until the budget is spent; true when finished. */
export class AtlasBuilder {
  private plan: Plan;
  private canvas: HTMLCanvasElement | null;
  private g: CanvasRenderingContext2D;
  private data: Uint8Array;
  private drawn = 0;
  private bandY = 0;
  private done = false;
  private out?: TextAtlas;

  constructor(items: readonly AtlasItem[]) {
    this.plan = planAtlas(items);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.plan.width; this.canvas.height = this.plan.height;
    this.g = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.g.fillStyle = '#000'; this.g.fillRect(0, 0, this.plan.width, this.plan.height);
    this.data = new Uint8Array(this.plan.width * this.plan.height);
  }

  get finished(): boolean { return this.done; }
  get atlas(): TextAtlas | undefined { return this.out; }

  step(budgetMs: number): boolean {
    if (this.done) return true;
    const t0 = performance.now();
    const { items, rects, ppm, width, height } = this.plan;
    while (this.drawn < items.length) {
      const it = items[this.drawn]!, r = rects[this.drawn]!;
      const g = this.g;
      g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.translate(r.x, r.y);
      try { it.draw(g, ppm); } finally { g.restore(); }
      this.drawn++;
      if (performance.now() - t0 > budgetMs) return false;
    }
    // read the canvas back in bands of rows: the red channel is the ink
    const band = 128;
    while (this.bandY < height) {
      const h = Math.min(band, height - this.bandY);
      const px = this.g.getImageData(0, this.bandY, width, h).data;
      const base = this.bandY * width;
      for (let i = 0, n = width * h; i < n; i++) this.data[base + i] = px[i * 4]!;
      this.bandY += h;
      if (performance.now() - t0 > budgetMs) return false;
    }
    this.finish();
    return true;
  }

  private finish(): void {
    const { width, height, ppm, items, rects, dropped } = this.plan;
    const tex = new THREE.DataTexture(this.data, width, height, THREE.RedFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = true; tex.anisotropy = 4;
    tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
    const map = new Map<string, AtlasRect>();
    items.forEach((it, i) => { const r = rects[i]!; map.set(it.key, [r.x / width, r.y / height, r.w / width, r.h / height]); });
    if (this.canvas) { this.canvas.width = this.canvas.height = 0; this.canvas = null; }
    this.out = { texture: tex, width, height, ppm, rects: map, dropped, bytes: width * height, dispose: () => tex.dispose() };
    this.done = true;
  }
}
