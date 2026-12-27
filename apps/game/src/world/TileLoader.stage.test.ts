/** The turns of the build steps of several tiles on the main thread (`stage`, TileLoader.ts). */
import { expect, it } from 'vitest';
import { stage } from './TileLoader.ts';

it('a step that waits for its worker does not hold the turn: the next tile starts meanwhile', async () => {
  const log: string[] = [];
  let answer = (): void => {};
  const worker = new Promise<void>((r) => { answer = r; });
  const first = stage(async () => { log.push('a asks'); await worker; log.push('a has it'); });
  const second = stage(async () => { log.push('b asks'); });
  await second;
  expect(log).toEqual(['a asks', 'b asks']);
  answer(); await first;
  expect(log).toEqual(['a asks', 'b asks', 'a has it']);
});

it('gives the turns in the order they were asked for, one step after another', async () => {
  const log: number[] = [];
  await Promise.all([0, 1, 2, 3].map((i) => stage(async () => { log.push(i); await Promise.resolve(); log.push(i); })));
  expect(log).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
});
