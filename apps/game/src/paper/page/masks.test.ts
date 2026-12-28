// The mask workers: what happens to a picture that comes when nobody waits for it any more.
import { afterEach, expect, it, vi } from 'vitest';
import { drawMasks, type MaskReply, type MaskRequest } from './masks.ts';

afterEach(() => vi.unstubAllGlobals());

it('lets go the pictures that come after the main thread took the work back', async () => {
  const made: { onmessage?: (e: { data: MaskReply }) => void; onerror?: () => void; sent: MaskRequest[] }[] = [];
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('Worker', class {
    sent: MaskRequest[] = [];
    constructor() { made.push(this); }
    postMessage(m: MaskRequest) { this.sent.push(m); }
    terminate() {}
  });
  const drawn = drawMasks({} as never, 4, 4), worker = made.find((w) => w.sent.length)!;
  made[0]!.onerror!();
  expect((await drawn).mask1).toBeUndefined();
  const close = vi.fn(), picture = { close } as unknown as ImageBitmap;
  worker.onmessage!({ data: { id: worker.sent[0]!.id, mask1: picture, mask2: picture, ms: 1 } });
  expect(close).toHaveBeenCalledTimes(2);
});
