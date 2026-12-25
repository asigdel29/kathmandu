/** Draws a tile's page masks on an OffscreenCanvas and hands them back packed (see masks.ts and maskPack.ts). */
import { packMask } from './maskPack.ts';
import { drawMasksWith, type MaskReply, type MaskRequest } from './masks.ts';

const scope = self as unknown as { onmessage: ((e: MessageEvent<MaskRequest>) => void) | null; postMessage(m: MaskReply, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, inp, size1, size2 } = e.data;
  const t0 = performance.now();
  const r = drawMasksWith(inp, size1, size2, (size) => {
    const canvas = new OffscreenCanvas(size, size);
    return { canvas, ctx: canvas.getContext('2d', { alpha: false, willReadFrequently: true })! }; // the pixels are read back to pack them
  });
  const pack = (c: OffscreenCanvas, two: boolean) => packMask(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, two);
  const reply: MaskReply = { id, mask1: r.mask1 && pack(r.mask1, false), mask2: r.mask2 && pack(r.mask2, true), ms: performance.now() - t0 };
  scope.postMessage(reply, [reply.mask1, reply.mask2].flatMap((m) => (m ? [m.runs.buffer] : [])));
};
