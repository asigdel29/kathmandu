/** Draws a tile's page masks on an OffscreenCanvas and hands them back as ImageBitmaps (see masks.ts). */
import { drawMasksWith, type MaskReply, type MaskRequest } from './masks.ts';

const scope = self as unknown as { onmessage: ((e: MessageEvent<MaskRequest>) => void) | null; postMessage(m: MaskReply, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, inp, size1, size2 } = e.data;
  const t0 = performance.now();
  const r = drawMasksWith(inp, size1, size2, (size) => {
    const canvas = new OffscreenCanvas(size, size);
    return { canvas, ctx: canvas.getContext('2d', { alpha: false })! };
  });
  const reply: MaskReply = { id, ms: performance.now() - t0 };
  const transfer: ImageBitmap[] = [];
  if (r.mask1) { reply.mask1 = r.mask1.transferToImageBitmap(); transfer.push(reply.mask1); }
  if (r.mask2) { reply.mask2 = r.mask2.transferToImageBitmap(); transfer.push(reply.mask2); }
  scope.postMessage(reply, transfer);
};
