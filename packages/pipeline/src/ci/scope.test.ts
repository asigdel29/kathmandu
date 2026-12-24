import { expect, it } from 'vitest';
import { allTileIds } from '@ktm/geo';
import { MAX_TILES, scopeViolations } from './scope.ts';
it('tile PRs may touch only their own tile directory', () => {
  expect(scopeViolations(['world/tiles/x14_y17/overrides.json', 'world/tiles/x14_y17/tile.md'], ['tile'])).toEqual([]);
  expect(scopeViolations(['world/tiles/x14_y17/overrides.json', 'packages/pipeline/src/cli.ts'], ['tile'])).toEqual(['packages/pipeline/src/cli.ts']);
  for (const path of ['world/tiles/x45_y00/tile.md', 'world/tiles/example/tile.md', 'world/tiles/README.md', 'world/tiles/x14_y17']) {
    expect(scopeViolations([path], ['tile'])).toEqual([path]);
  }
  expect(scopeViolations(['world/heroes/swayambhunath/build.py', 'world/heroes/swayambhunath/hero.json'], ['hero'])).toEqual([]);
  expect(scopeViolations(['apps/game/src/main.ts'], ['gamedev'])).toEqual([]);
});
it('a tile PR may hold a batch, up to the limit, and still nothing outside the tile folders', () => {
  const batch = (n: number) => allTileIds().slice(0, n).map((id) => `world/tiles/${id}/tile.md`);
  expect(MAX_TILES).toBe(20);
  expect(scopeViolations(batch(MAX_TILES), ['tile'])).toEqual([]);
  expect(scopeViolations(batch(MAX_TILES + 1), ['tile'])).toHaveLength(1);
  expect(scopeViolations([...batch(2), 'packages/pipeline/src/cli.ts'], ['tile'])).toEqual(['packages/pipeline/src/cli.ts']);
  expect(scopeViolations(['world/heroes/a/hero.json', 'world/heroes/b/hero.json'], ['hero'])).toHaveLength(1);
});
