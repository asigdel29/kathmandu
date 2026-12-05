/**
 * The page's relief (prominence of the heights and the cut card layers of every hill) worked out in a worker: it is
 * about a tenth of a second of arithmetic per tile, which on the main thread stalled a frame each time a tile
 * streamed in. Where there is no worker the same arithmetic runs here.
 */
import { poolSize } from '../../boot/width.ts';
import { reliefFromData, reliefOf, type Relief, type ReliefData, type ReliefJob } from './contour.ts';

export interface ReliefRequest { id: number; job: ReliefJob }
export interface ReliefReply { id: number; data?: ReliefData; error?: string }

let workers: Worker[] | undefined;
let nextId = 1, turn = 0;
const pending = new Map<number, (r: ReliefReply) => void>();

function getWorkers(): Worker[] {
  if (workers) return workers;
  workers = [];
  if (typeof Worker === 'undefined') return workers;
  try {
    for (let i = 0, n = poolSize(1, 3); i < n; i++) {
      const w = new Worker(new URL('./reliefWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<ReliefReply>) => { const done = pending.get(e.data.id); pending.delete(e.data.id); done?.(e.data); };
      // a worker that fails to start hands all its work back to the main thread
      w.onerror = () => { for (const x of workers ?? []) x.terminate(); workers = []; const stuck = [...pending.values()]; pending.clear(); for (const f of stuck) f({ id: -1, error: 'worker failed' }); };
      workers.push(w);
    }
  } catch { workers = []; }
  return workers;
}

/** Whether a relief can be worked out off the main thread here. */
export const reliefWorkerAvailable = (): boolean => getWorkers().length > 0;

/** One tile's relief, with its lookup. `h` is the tile's own heights (the lookup keeps it). */
export async function computeRelief(job: ReliefJob): Promise<Relief> {
  const pool = getWorkers();
  if (pool.length) {
    const w = pool[turn++ % pool.length]!;
    const id = nextId++;
    const reply = await new Promise<ReliefReply>((resolve) => { pending.set(id, resolve); w.postMessage({ id, job } satisfies ReliefRequest); });
    if (reply.data) return reliefFromData(job.h, job.n, job.cellM, reply.data);
  }
  return reliefFromData(job.h, job.n, job.cellM, reliefOf(job));
}
