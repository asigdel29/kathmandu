/**
 * The page's mask canvases, drawn from the tile's own geometry (the road ribbons, water polygons, building roofs and
 * printed markings the pipeline and nav already provide). Antialiased coverage is what the page shader sharpens into
 * crisp edges, so a texel here is not a pixel on screen.
 *
 *  mask 1 (roads, 2048 px per tile at full detail):  R asphalt, G footpaths and tracks, B markings (zebra bars, centre line)
 *  mask 2 (river and footprints, 1024 px):           R water, G building roofs
 *
 * The drawing runs in a worker on an OffscreenCanvas, so streaming a tile in never stalls a frame; where there is no
 * worker the same drawing runs on the main thread.
 */
import { poolSize } from '../../boot/width.ts';

export const TILE_M = 800;

/** Triangles as flat [x0, z0, x1, z1, x2, z2, ...] in tile-local metres. */
export type TriList = Float32Array;

export interface MaskInputs {
  asphalt?: TriList; dirt?: TriList; marks?: TriList; water?: TriList; roofs?: TriList;
}

/** A drawn mask: an ImageBitmap (worker) or a canvas (main thread). */
export type MaskImage = ImageBitmap | HTMLCanvasElement;
export interface MaskResult { mask1?: MaskImage; mask2?: MaskImage; ms: number }

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function fillTris(ctx: Ctx, tris: TriList | undefined, color: string, k: number): void {
  if (!tris || tris.length < 6) return;
  ctx.fillStyle = color;
  // chunks keep one path small enough for the rasteriser; each chunk is one analytic-coverage fill (no seams inside it)
  const CHUNK = 6000 * 6;
  for (let s = 0; s < tris.length; s += CHUNK) {
    ctx.beginPath();
    const end = Math.min(tris.length, s + CHUNK);
    for (let i = s; i < end; i += 6) {
      ctx.moveTo(tris[i]! * k, tris[i + 1]! * k); ctx.lineTo(tris[i + 2]! * k, tris[i + 3]! * k); ctx.lineTo(tris[i + 4]! * k, tris[i + 5]! * k); ctx.closePath();
    }
    ctx.fill();
  }
}

/** Draw into `make(size)`'s canvas: mask 1 when the tile has roads or markings, mask 2 when it has water or footprints. */
export function drawMasksWith<C extends { width: number }>(inp: MaskInputs, size1: number, size2: number, make: (size: number) => { canvas: C; ctx: Ctx }): { mask1?: C; mask2?: C } {
  const out: { mask1?: C; mask2?: C } = {};
  const start = (size: number) => {
    const m = make(size);
    m.ctx.fillStyle = '#000'; m.ctx.fillRect(0, 0, size, size);
    m.ctx.globalCompositeOperation = 'lighten';
    return m;
  };
  if (inp.asphalt?.length || inp.dirt?.length || inp.marks?.length) {
    const { canvas, ctx } = start(size1), k = size1 / TILE_M;
    fillTris(ctx, inp.asphalt, '#ff0000', k); fillTris(ctx, inp.dirt, '#00ff00', k); fillTris(ctx, inp.marks, '#0000ff', k);
    out.mask1 = canvas;
  }
  if (inp.water?.length || inp.roofs?.length) {
    const { canvas, ctx } = start(size2), k = size2 / TILE_M;
    fillTris(ctx, inp.water, '#ff0000', k); fillTris(ctx, inp.roofs, '#00ff00', k);
    out.mask2 = canvas;
  }
  return out;
}

/** Messages of the mask worker. */
export interface MaskRequest { id: number; inp: MaskInputs; size1: number; size2: number }
export interface MaskReply { id: number; mask1?: ImageBitmap; mask2?: ImageBitmap; ms: number }

const mainCanvas = (size: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d', { alpha: false })! };
};

let workers: Worker[] | undefined;
let nextId = 1, turn = 0;
const pending = new Map<number, (r: MaskReply) => void>();

function getWorkers(): Worker[] {
  if (workers) return workers;
  workers = [];
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return workers;
  const count = poolSize(2, 4);
  try {
    for (let i = 0; i < count; i++) {
      const w = new Worker(new URL('./maskWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<MaskReply>) => {
        const done = pending.get(e.data.id); pending.delete(e.data.id);
        if (done) done(e.data); else { e.data.mask1?.close(); e.data.mask2?.close(); } // the main thread has drawn this tile already
      };
      // a worker that fails to start hands all its work back to the main thread
      w.onerror = () => { for (const x of workers ?? []) x.terminate(); workers = []; const stuck = [...pending.values()]; pending.clear(); for (const f of stuck) f({ id: -1, ms: -1 }); };
      workers.push(w);
    }
  } catch { workers = []; }
  return workers;
}

/** Draw a tile's masks: off the main thread where the browser allows it, else here. */
export async function drawMasks(inp: MaskInputs, size1: number, size2: number): Promise<MaskResult> {
  const pool = getWorkers();
  if (pool.length) {
    const w = pool[turn++ % pool.length]!;
    const id = nextId++;
    const reply = await new Promise<MaskReply>((resolve) => {
      pending.set(id, resolve);
      // the typed arrays are copied (the tile's own lists stay valid); a tile's lists are a few hundred KB
      w.postMessage({ id, inp, size1, size2 } satisfies MaskRequest);
    });
    if (reply.ms >= 0) return { mask1: reply.mask1, mask2: reply.mask2, ms: reply.ms };
  }
  const t0 = performance.now();
  const r = drawMasksWith(inp, size1, size2, mainCanvas);
  return { ...r, ms: performance.now() - t0 };
}
