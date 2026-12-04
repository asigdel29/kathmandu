/** The print worker: runs a build with every print recorded and sends the pictures back (see replay.ts). */
import * as THREE from 'three';
import { stockTextures } from '../stock.ts';
import { jobKey } from './jobs.ts';
import { runJob } from './run.ts';
import { recordPrints, type PrintRecord } from './replay.ts';
import type { PrintJob } from './jobs.ts';

export interface PrintRequest { id: number; job: PrintJob }
export interface PrintReply { id: number; records?: PrintRecord[]; ms: number; error?: string }

const scope = self as unknown as { onmessage: ((e: MessageEvent<PrintRequest>) => void) | null; postMessage(m: PrintReply, transfer: Transferable[]): void; document?: unknown };

// The builders make their scratch canvases with document.createElement('canvas'); here that is an OffscreenCanvas.
scope.document ??= { createElement: (tag: string) => { if (tag !== 'canvas') throw new Error(`print worker: no <${tag}>`); return new OffscreenCanvas(300, 150); } };

let paper: ReturnType<typeof stockTextures> | undefined;

scope.onmessage = (e) => {
  const { id, job } = e.data;
  const t0 = performance.now();
  try {
    paper ??= stockTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer);
    const { records } = recordPrints(() => runJob(job, paper!));
    const transfer: Transferable[] = [];
    for (const r of records) { if (r.image) transfer.push(r.image); if (r.glow) transfer.push(r.glow); }
    scope.postMessage({ id, records, ms: performance.now() - t0 }, transfer);
  } catch (err) {
    scope.postMessage({ id, ms: performance.now() - t0, error: `${jobKey(job)}: ${err instanceof Error ? err.message : String(err)}` }, []);
  }
};
