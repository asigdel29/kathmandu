import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { TERRAIN_CREDIT } from './Menus.ts';

describe('the attribution line', () => {
  it('names the terrain tiles and OpenStreetMap, and the Pause sheet prints it', () => {
    expect(TERRAIN_CREDIT).toContain('Terrain: Mapzen/AWS Terrain Tiles');
    expect(TERRAIN_CREDIT).toContain('OpenStreetMap');
    expect(readFileSync(new URL('./Menus.ts', import.meta.url), 'utf8')).toContain('TERRAIN_CREDIT }');
  });
});
