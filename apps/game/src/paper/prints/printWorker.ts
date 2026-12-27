/** The print worker: runs a build with every print recorded and sends the pictures back (see replay.ts). A job it kept on an earlier visit is read back instead (store.ts). */
import * as THREE from 'three';
import { stockTextures } from '../stock.ts';
import { jobKey } from './jobs.ts';
import { runJob } from './run.ts';
import { readbackIsSlow } from '../lib/paperkit-2d.js';
import { detachBitmap, recordPrints, transferablesOf, type PrintRecord } from './replay.ts';
import { copyPictures, loadJob, saveJob, storeKey } from './store.ts';
import type { PrintJob, Share } from './jobs.ts';

/** `keep: false` leaves the job out of the store (a page that wants every print drawn fresh). `share`: only these of its prints. */
export interface PrintRequest { id: number; job: PrintJob; keep?: boolean; share?: Share }
/** `cached`: the pictures were read from the store, not drawn. A second reply, `stored`, follows when the job has been kept for the next visit. */
export interface PrintReply { id: number; records?: PrintRecord[]; ms: number; error?: string; cached?: boolean; stored?: boolean }

const scope = self as unknown as { onmessage: ((e: MessageEvent<PrintRequest>) => void) | null; postMessage(m: PrintReply, transfer: Transferable[]): void; document?: unknown };

// The builders make their scratch canvases with document.createElement('canvas'); here that is an OffscreenCanvas.
scope.document ??= { createElement: (tag: string) => { if (tag !== 'canvas') throw new Error(`print worker: no <${tag}>`); return new OffscreenCanvas(300, 150); } };

let paper: ReturnType<typeof stockTextures> | undefined;

/** This file's own name, which has a hash of the drawing code in it (store.ts). A development server's name never changes, so nothing is kept there. */
const code = import.meta.env.DEV ? undefined : (self as unknown as { location: Location }).location.pathname.split('/').pop();

scope.onmessage = async (e) => {
  const { id, job, keep = true, share } = e.data;
  const t0 = performance.now();
  try {
    // In WebKit a landmark's cards (hundreds) are handed over as bitmaps: reading each back would hold the GPU process, which the
    // page draws with too, for seconds. The store needs pixels, so such a job is not kept.
    const bitmaps = job.kind === 'hero' && readbackIsSlow();
    // a job printed for where the player stands now (a density for each card) is not worth keeping
    const key = keep && !bitmaps && !(job.kind === 'hero' && Array.isArray(job.detail)) ? storeKey(job, code) : undefined;
    const kept = key ? await loadJob(key, share) : undefined;
    if (kept) { scope.postMessage({ id, records: kept, ms: performance.now() - t0, cached: true }, transferablesOf(kept)); return; }
    paper ??= stockTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer);
    const { records } = recordPrints(() => runJob(job, paper!), bitmaps ? detachBitmap : undefined, share);
    const pictures = key ? copyPictures(records) : undefined;
    const ms = performance.now() - t0;
    const outline = records.map((r) => ({ ...r, image: undefined, glow: null }));
    scope.postMessage({ id, records, ms }, transferablesOf(records));
    if (key && pictures) { const ok = await saveJob(key, outline, pictures, share); if (ok) scope.postMessage({ id, ms: 0, stored: true }, []); }
  } catch (err) {
    scope.postMessage({ id, ms: performance.now() - t0, error: `${jobKey(job)}: ${err instanceof Error ? err.message : String(err)}` }, []);
  }
};
