/** Works out a tile's relief off the main thread (see relief.ts). */
import { reliefOf, type ReliefData } from './contour.ts';
import type { ReliefReply, ReliefRequest } from './relief.ts';

const scope = self as unknown as { onmessage: ((e: MessageEvent<ReliefRequest>) => void) | null; postMessage(m: ReliefReply, transfer: ArrayBuffer[]): void };

/** The arrays of a relief that the worker hands over rather than copies. */
function transferable(d: ReliefData): ArrayBuffer[] {
  const m = d.mesh;
  return [d.pageY, d.psi, m.positions, m.normals, m.level, m.kind, m.wallV, m.indices].map((a) => a.buffer as ArrayBuffer);
}

scope.onmessage = (e) => {
  const { id, job } = e.data;
  try {
    const data = reliefOf(job);
    scope.postMessage({ id, data }, transferable(data));
  } catch (err) {
    scope.postMessage({ id, error: String(err) }, []);
  }
};
