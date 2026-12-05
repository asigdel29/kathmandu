/**
 * The facade and roof prints as two texture arrays (one layer per print: 9 styles x 5 variants of facade, 3 kinds x 5
 * variants of roof), so every building of a style and variant shares one texture and the whole tile draws with one
 * material. Prints are painted on first use (a style the tile needs) and cached: each layer is uploaded alone.
 * The facade layers carry their window mask in the alpha channel.
 */
import * as THREE from 'three';
import { nextFrame } from '../../frame.ts';
import type { PrintJob } from '../prints/jobs.ts';
import { releasePrints } from '../prints/replay.ts';
import { prints } from '../prints/service.ts';
import { CELL_PX, FACADE_STYLES, paintFacade, paintRoof, ROOF_KINDS, VARIANTS, type FacadeStyle, type RoofKind } from './prints.ts';

export interface PrintStat { kind: 'facade' | 'roof'; key: string; variant: number; ms: number }

type Pixels = { data: Uint8ClampedArray | Uint8Array };
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function pixelsOf(c: AnyCanvas): Pixels {
  return (c.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, c.width, c.height);
}

export function facadeLayer(style: number, variant: number): number { return style * VARIANTS + variant; }
export function roofLayer(kind: number, variant: number): number { return kind * VARIANTS + variant; }

/** Which roof print a building's roof takes: pitched sheets are kraft tile, tin sheds a corrugated lid, the rest poured slab. */
export function roofKindFor(styleName: string, pitched: boolean): number {
  return ROOF_KINDS.indexOf(pitched ? 'tile' : styleName === 'tin_shed' ? 'tin' : 'flat');
}

export class PrintAtlas {
  readonly facades: THREE.DataArrayTexture;
  readonly roofs: THREE.DataArrayTexture;
  readonly stats: PrintStat[] = [];
  private facadeData: Uint8Array;
  private roofData: Uint8Array;
  private haveFacade = new Set<number>();
  private haveRoof = new Set<number>();

  constructor(renderer?: THREE.WebGLRenderer) {
    const layerBytes = CELL_PX * CELL_PX * 4;
    this.facadeData = new Uint8Array(layerBytes * FACADE_STYLES.length * VARIANTS);
    this.roofData = new Uint8Array(layerBytes * ROOF_KINDS.length * VARIANTS);
    this.facades = this.makeArray(this.facadeData, FACADE_STYLES.length * VARIANTS, renderer);
    this.roofs = this.makeArray(this.roofData, ROOF_KINDS.length * VARIANTS, renderer);
  }

  private makeArray(data: Uint8Array, depth: number, renderer?: THREE.WebGLRenderer): THREE.DataArrayTexture {
    const t = new THREE.DataArrayTexture(data, CELL_PX, CELL_PX, depth);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 4);
    t.needsUpdate = true;
    return t;
  }

  /** Copy one painted canvas into a layer, rows flipped so v = 0 is the foot of the cell; the mask goes in alpha. */
  private store(data: Uint8Array, layer: number, canvas: AnyCanvas, mask: AnyCanvas | null): void {
    const px = pixelsOf(canvas).data, m = mask ? pixelsOf(mask).data : null;
    const W = CELL_PX, base = layer * W * W * 4;
    for (let y = 0; y < W; y++) {
      const src = y * W * 4, dst = base + (W - 1 - y) * W * 4;
      for (let x = 0; x < W; x++) {
        const s = src + x * 4, d = dst + x * 4;
        data[d] = px[s]!; data[d + 1] = px[s + 1]!; data[d + 2] = px[s + 2]!;
        data[d + 3] = m ? (m[s]! > 6 ? 255 : 0) : 255;
      }
    }
  }

  hasFacade(style: number): boolean { return this.haveFacade.has(style); }
  hasRoof(kind: number): boolean { return this.haveRoof.has(kind); }

  /** Paint the five variants of one facade style (one print per call to `step`, so a caller can yield between prints). */
  *paintFacades(style: number): Generator<PrintStat> {
    if (this.haveFacade.has(style)) return;
    const name = FACADE_STYLES[style] as FacadeStyle | undefined;
    if (!name) { this.haveFacade.add(style); return; }
    for (let v = 0; v < VARIANTS; v++) {
      const r = paintFacade(name, v);
      const layer = facadeLayer(style, v);
      this.store(this.facadeData, layer, r.canvas, r.mask);
      this.facades.addLayerUpdate(layer);
      const stat: PrintStat = { kind: 'facade', key: name, variant: v, ms: r.ms };
      this.stats.push(stat);
      yield stat;
    }
    this.haveFacade.add(style);
    this.facades.needsUpdate = true;
  }

  *paintRoofs(kind: number): Generator<PrintStat> {
    if (this.haveRoof.has(kind)) return;
    const name = ROOF_KINDS[kind] as RoofKind | undefined;
    if (!name) { this.haveRoof.add(kind); return; }
    for (let v = 0; v < VARIANTS; v++) {
      const r = paintRoof(name, v);
      const layer = roofLayer(kind, v);
      this.store(this.roofData, layer, r.canvas, null);
      this.roofs.addLayerUpdate(layer);
      const stat: PrintStat = { kind: 'roof', key: name, variant: v, ms: r.ms };
      this.stats.push(stat);
      yield stat;
    }
    this.haveRoof.add(kind);
    this.roofs.needsUpdate = true;
  }

  /**
   * Paint everything a tile needs, yielding between prints so the frame loop keeps running: each print starts on a frame
   * of its own (a hidden tab, which has none, goes on after 100 ms).
   */
  /** Callers waiting on prints right now (a tile being dressed): a background job (prewarm) paints at frame pace while there are any. */
  private urgent = 0;

  async ensure(styles: Iterable<number>, roofKinds: Iterable<number>, yieldFn: () => Promise<void> = nextFrame, background = false): Promise<void> {
    const step = background ? () => (this.urgent > 0 ? nextFrame() : yieldFn()) : yieldFn;
    if (!background) this.urgent++;
    try {
      const jobs: Promise<void>[] = [];
      for (const s of new Set(styles)) jobs.push(this.once(`f${s}`, () => this.printed({ kind: 'facades', style: s }, () => this.haveFacade.has(s), () => this.paintFacades(s), step)));
      for (const k of new Set(roofKinds)) jobs.push(this.once(`r${k}`, () => this.printed({ kind: 'roofs', roof: k }, () => this.haveRoof.has(k), () => this.paintRoofs(k), step)));
      await Promise.all(jobs);
    } finally { if (!background) this.urgent--; }
  }

  /** One print set: drawn in the print worker and stored here in one go, or (no worker) drawn one print per `step`. */
  private async printed(job: PrintJob, have: () => boolean, paint: () => Generator<PrintStat>, step: () => Promise<void>): Promise<void> {
    if (have()) return;
    const records = await prints.prepare(job);
    if (have()) { if (records) releasePrints(records); return; }
    if (records) {
      // the pictures are on canvases already: each variant is copied into the atlas on a step of its own (a replay that kept the rest)
      const gen = paint();
      for (;;) {
        const { done } = prints.replay(records, () => gen.next(), true).result;
        if (done) break;
        await step();
      }
      releasePrints(records.filter((r) => !r.taken));
      return;
    }
    for (const _ of paint()) await step();
  }

  /** One painting job per print set, shared by every tile that asks for it while it runs. */
  private inflight = new Map<string, Promise<void>>();
  private once(key: string, job: () => Promise<void>): Promise<void> {
    let p = this.inflight.get(key);
    if (!p) { p = job().finally(() => this.inflight.delete(key)); this.inflight.set(key, p); }
    return p;
  }

  /** Paint every print now (tests, and the tool that checks them). */
  paintAll(): void {
    for (let s = 0; s < FACADE_STYLES.length; s++) for (const _ of this.paintFacades(s));
    for (let k = 0; k < ROOF_KINDS.length; k++) for (const _ of this.paintRoofs(k));
  }

  /** The RGBA pixels (v = 0 at the cell's foot) of one facade layer, for tests. */
  facadePixels(style: number, variant: number): Uint8Array {
    const n = CELL_PX * CELL_PX * 4, o = facadeLayer(style, variant) * n;
    return this.facadeData.subarray(o, o + n);
  }
}
