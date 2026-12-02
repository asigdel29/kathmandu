/**
 * The airfield's sheets made in a worker. The main thread hands over the terrain tiles near the airfield (their height
 * grids, a few tens of KB) and gets typed arrays back; it only wraps them in geometry.
 */
import type { Sheet, TerrainTile } from './airfieldMesh.ts';
import type { TiaData } from './tia.ts';
import type { SheetsReply, SheetsRequest } from './airfieldWorker.ts';

let worker: Worker | undefined | null;
let nextId = 1;
const pending = new Map<number, { resolve: (s: Sheet[]) => void; reject: (e: Error) => void }>();

function get(): Worker | null {
  if (worker !== undefined) return worker;
  worker = null;
  if (typeof Worker === 'undefined') return worker;
  try {
    const w = new Worker(new URL('./airfieldWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<SheetsReply>) => {
      const p = pending.get(e.data.id); pending.delete(e.data.id);
      if (!p) return;
      if (e.data.sheets) p.resolve(e.data.sheets); else p.reject(new Error(e.data.error ?? 'airfield sheets failed'));
    };
    w.onerror = () => { worker = null; for (const p of pending.values()) p.reject(new Error('airfield worker failed')); pending.clear(); };
    worker = w;
  } catch { worker = null; }
  return worker;
}

export function sheetsWorkerAvailable(): boolean { return get() !== null; }

/** The airfield's sheets on the given terrain, made off the main thread. Rejects where there is no worker (the caller lays them itself). */
export function layInWorker(data: TiaData, tiles: readonly TerrainTile[]): Promise<Sheet[]> {
  const w = get();
  if (!w) return Promise.reject(new Error('no worker'));
  const id = nextId++;
  return new Promise<Sheet[]>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, data, tiles: tiles.map((t) => ({ id: t.id, height: t.height })) } satisfies SheetsRequest);
  });
}
