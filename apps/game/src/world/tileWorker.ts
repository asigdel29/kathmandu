/** The tile worker: the arithmetic of a tile that arrives (dressJob.ts), off the main thread. */
import { dressBuffers, runDress, type DressRequest, type DressResult } from './dressJob.ts';

export interface TileRequest { id: number; req: DressRequest }
export interface TileReply { id: number; result?: DressResult; ms: number; error?: string }

const scope = self as unknown as { onmessage: ((e: MessageEvent<TileRequest>) => void) | null; postMessage(m: TileReply, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, req } = e.data;
  const t0 = performance.now();
  try {
    const result = runDress(req);
    scope.postMessage({ id, result, ms: performance.now() - t0 }, dressBuffers(result));
  } catch (err) {
    scope.postMessage({ id, ms: performance.now() - t0, error: err instanceof Error ? err.message : String(err) }, []);
  }
};
