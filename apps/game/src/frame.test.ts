/** The pace of a long run of small steps: by the time it has used, not one frame a step. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { paceByFrame } from './frame.ts';

describe('paceByFrame', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('gives up a frame only once its time is used, and takes more steps a frame where frames are slow', async () => {
    let now = 0, frames = 0, frameMs = 16;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { frames++; now += frameMs; f(); return 0; });
    const run = async (steps: number): Promise<number> => {
      const paced = paceByFrame(3), before = frames;
      for (let i = 0; i < steps; i++) { now += 1; await paced(); }
      return frames - before;
    };
    expect(await run(30)).toBe(10); // 3 ms of steps a frame
    frameMs = 2000;
    expect(await run(1000)).toBeLessThan(10); // not 333 frames of 2 s
  });
});
