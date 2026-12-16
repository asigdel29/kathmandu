// Tests for the command line of `validate-all`.
import { expect, it } from 'vitest';
import { parseArgs } from './validate-all.ts';

it('reads tiles and options in any order', () => {
  expect(parseArgs([])).toEqual({ tiles: [], warnings: false });
  expect(parseArgs(['x14_y17', '--concurrency', '4', '--warnings', '--base', 'https://world.test/', 'x15_y17']))
    .toEqual({ tiles: ['x14_y17', 'x15_y17'], warnings: true, concurrency: 4, base: 'https://world.test/' });
});

it('rejects an option it does not know, a bad number and a bad tile id', () => {
  expect(() => parseArgs(['--fast'])).toThrow(/usage/);
  expect(() => parseArgs(['--concurrency', '0'])).toThrow(/usage/);
  expect(() => parseArgs(['--base'])).toThrow(/usage/);
  expect(() => parseArgs(['basantapur'])).toThrow();
});
