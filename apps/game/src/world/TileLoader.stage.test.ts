/** The turns of the build steps of several tiles on the main thread (`stage`, TileLoader.ts). */
import { afterEach, expect, it, vi } from 'vitest';
import { nextFrame } from '../frame.ts';
import { stage, stagePace } from './TileLoader.ts';

afterEach(() => { stagePace.roam = false; });

/** Two stages, the first of which waits for a worker that answers when told to. */
function two() {
  const log: string[] = [];
  let answer = (): void => {};
  const worker = new Promise<void>((r) => { answer = r; });
  const first = stage(async () => { log.push('a asks'); await worker; log.push('a has it'); });
  const second = stage(async () => { log.push('b asks'); });
  return { log, answer: () => { answer(); }, first, second };
}

it('for the free camera, a step that waits for its worker does not hold the turn: the next tile starts meanwhile', async () => {
  stagePace.roam = true;
  const { log, answer, first, second } = two();
  await second;
  expect(log).toEqual(['a asks', 'b asks']);
  answer(); await first;
  expect(log).toEqual(['a asks', 'b asks', 'a has it']);
});

it('in play and in a capture run, one stage is over before the next one starts', async () => {
  const { log, answer, first, second } = two();
  await vi.waitFor(() => { expect(log).toEqual(['a asks']); }, 4000);
  for (let i = 0; i < 5; i++) await nextFrame(); // the second had its chance to start
  const meanwhile = [...log];
  answer(); await Promise.all([first, second]);
  expect(meanwhile).toEqual(['a asks']);
  expect(log).toEqual(['a asks', 'a has it', 'b asks']);
});

it('a stage goes on when the camera changes between play and the free view halfway', async () => {
  const log: string[] = [];
  const step = (name: string) => stage(async (pause) => { log.push(name); await pause(); log.push(name); });
  const held = step('held');
  stagePace.roam = true;
  const free = step('free');
  await held;
  stagePace.roam = false;
  await Promise.all([free, step('held again')]);
  expect(log).toHaveLength(6);
});

it('gives the turns in the order they were asked for, one step after another', async () => {
  stagePace.roam = true;
  const log: number[] = [];
  await Promise.all([0, 1, 2, 3].map((i) => stage(async () => { log.push(i); await Promise.resolve(); log.push(i); })));
  expect(log).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
});
