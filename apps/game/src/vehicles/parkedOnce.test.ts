/** The parked vehicles are set out one time in both orders of the driving code and the full start tile. */
import { describe, expect, it, vi } from 'vitest';
import { parkedOnce } from './parkedOnce.ts';

const tick = () => new Promise((r) => setTimeout(r));

describe('parkedOnce', () => {
  /** A start as `main.ts` makes it: the start asks with what is loaded, and the code, when it was not, asks as it arrives. */
  async function start(codeAtStart: boolean, tileFull: boolean) {
    let arrive = () => {};
    const full = tileFull ? undefined : new Promise<void>((r) => { arrive = r; });
    const setOut = vi.fn(async () => {});
    const park = parkedOnce(setOut, () => full);
    void park(codeAtStart);
    if (!codeAtStart) void park(true);
    await tick();
    const early = setOut.mock.calls.length;
    arrive();
    await tick();
    return { early, calls: setOut.mock.calls.length };
  }

  it('sets them out one time when the full tile arrives after the driving code', async () => {
    expect(await start(true, false)).toEqual({ early: 0, calls: 1 });
    expect(await start(false, false)).toEqual({ early: 0, calls: 1 });
  });
  it('sets them out one time on a tile that is full at the start', async () => {
    expect(await start(true, true)).toEqual({ early: 1, calls: 1 });
    expect(await start(false, true)).toEqual({ early: 1, calls: 1 });
  });
  it('tries again after a set that failed', async () => {
    const setOut = vi.fn(async () => {}).mockRejectedValueOnce(new Error('cards'));
    const park = parkedOnce(setOut, () => undefined);
    await expect(park(true)).rejects.toThrow('cards');
    await park(true);
    await park(true);
    expect(setOut).toHaveBeenCalledTimes(2);
  });
  it('sets out nothing until the driving code is in', async () => {
    const setOut = vi.fn(async () => {});
    const park = parkedOnce(setOut, () => undefined);
    await park(false);
    expect(setOut).not.toHaveBeenCalled();
    await park(true);
    await park(true);
    expect(setOut).toHaveBeenCalledTimes(1);
  });
});
