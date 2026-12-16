// Tests for the command line, the changed-tile list and the reports of `pipeline check`.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedTiles, checkReport, jsonReport, markdownReport, parseArgs } from './check.ts';
import { buildTile } from '../build/tile.ts';
import { FIXTURE_ID, FIXTURE_NOTES, building, fixtureFeatures, fixtureInput, fixtureProps, flatHeight, prop, road } from '../tilekit/fixture.ts';
import { checkTile } from '../tilekit/check.ts';
import { loadCheckInput } from '../tilekit/load.ts';

describe('parseArgs', () => {
  it('reads tiles and options in any order', () => {
    expect(parseArgs(['x14_y17', '--json', 'x15_y17'])).toEqual({ tiles: ['x14_y17', 'x15_y17'], json: true, fetchNeighbours: false });
    expect(parseArgs(['--all-changed', 'origin/main', '--summary', 'out.md', '--fetch-neighbours']))
      .toEqual({ tiles: [], json: false, fetchNeighbours: true, base: 'origin/main', summary: 'out.md' });
  });
  it('rejects an option it does not know, a missing value and a bad tile id', () => {
    expect(() => parseArgs(['--fast'])).toThrow(/usage/);
    expect(() => parseArgs(['--all-changed'])).toThrow(/usage/);
    expect(() => parseArgs(['--all-changed', '--json'])).toThrow(/usage/);
    expect(() => parseArgs(['x14_y17', '--summary', '--json'])).toThrow(/usage/);
    expect(() => parseArgs(['x45_y17'])).toThrow();
    expect(() => parseArgs(['basantapur'])).toThrow();
    expect(() => parseArgs([])).toThrow(/usage/);
  });
  it('checks a repeated tile only once', () => {
    expect(parseArgs(['x14_y17', 'x14_y17']).tiles).toEqual(['x14_y17']);
  });
});

describe('changedTiles', () => {
  it('lists each tile folder once, sorted, and ignores other paths', () => {
    expect(changedTiles(['world/tiles/x02_y03/tile.md', 'world/tiles/x01_y01/overrides.json', 'world/tiles/x02_y03/props.extra.json', 'docs/runbooks/tile.md', 'world/heroes/a/hero.json', 'world/tiles/README.md']))
      .toEqual(['x01_y01', 'x02_y03']);
  });
});

describe('reports', () => {
  const ok = checkTile(fixtureInput());
  const bad = checkTile(fixtureInput({ propsText: JSON.stringify({ props: [...fixtureProps(), prop('shrine', 800, 350), prop('sign', 305, 409.9)] }) }));
  it('prints the findings of every tile and one total line', () => {
    const lines = checkReport([ok, bad]);
    expect(lines).toContain(`OK ${FIXTURE_ID}: 0 errors, 0 warnings`);
    expect(lines.at(-1)).toBe('check: 2 tiles, 1 failed, 1 error, 1 warning');
  });
  it('gives the same findings as JSON', () => {
    const json = JSON.parse(jsonReport([ok, bad])) as { ok: boolean; tiles: { id: string; errors: number; findings: unknown[] }[] };
    expect(json.ok).toBe(false);
    expect(json.tiles.map((t) => t.errors)).toEqual([0, 1]);
    expect(json.tiles[1]!.findings).toContainEqual(expect.objectContaining({ level: 'error', rule: 'props.tile' }));
  });
  it('writes a summary with the errors and the warnings and no info line', () => {
    const md = markdownReport([ok, bad]);
    expect(md).toMatch(/^## Tile check/);
    expect(md).toMatch(new RegExp(`\\| ${FIXTURE_ID} \\| 1 \\| 1 \\|`));
    expect(md).toMatch(/props\.tile/);
    expect(md).toMatch(/props\.band/);
    expect(md).not.toMatch(/INFO/);
  });
});

describe('loadCheckInput', () => {
  it('reads the tile folder, the features, a neighbour and the built terrain', () => {
    const root = mkdtempSync(join(tmpdir(), 'tilekit-'));
    const dirs = { world: join(root, 'world'), features: join(root, 'features'), terrain: join(root, 'terrain'), tiles: join(root, 'tiles') };
    for (const d of [join(dirs.world, 'tiles', FIXTURE_ID), join(dirs.world, 'tiles', 'x11_y10'), dirs.features, dirs.terrain, join(dirs.tiles, FIXTURE_ID)]) mkdirSync(d, { recursive: true });
    const lines = (fs: unknown[]): string => fs.map((f) => JSON.stringify(f)).join('\n');
    writeFileSync(join(dirs.features, `${FIXTURE_ID}.geojsonl`), `${lines(fixtureFeatures())}\n`);
    writeFileSync(join(dirs.features, 'x11_y10.geojsonl'), lines(fixtureFeatures()));
    writeFileSync(join(dirs.world, 'tiles', 'x11_y10', 'overrides.json'), JSON.stringify({ buildings: { a200004: { remove: true } } }));
    writeFileSync(join(dirs.world, 'tiles', FIXTURE_ID, 'overrides.json'), JSON.stringify({ zone: 'suburb', buildings: {} }));
    writeFileSync(join(dirs.world, 'tiles', FIXTURE_ID, 'props.extra.json'), JSON.stringify({ props: fixtureProps() }));
    writeFileSync(join(dirs.world, 'tiles', FIXTURE_ID, 'tile.md'), FIXTURE_NOTES);
    writeFileSync(join(dirs.tiles, FIXTURE_ID, 'height.f32'), new Uint8Array(flatHeight().buffer));
    const input = loadCheckInput(FIXTURE_ID, dirs);
    expect(input.features).toHaveLength(fixtureFeatures().length);
    expect(input.neighbours).toMatchObject([{ id: 'x11_y10', removed: ['a200004'] }]);
    expect(input.heightIsBuilt).toBe(true);
    expect(checkTile(input).findings).toEqual([expect.objectContaining({ level: 'warning', rule: 'files', message: expect.stringMatching(/neighbours.*--fetch-neighbours/) })]);
    const bare = loadCheckInput('x20_y20', dirs);
    expect(bare).toMatchObject({ features: undefined, notesText: undefined, height: undefined, heightIsBuilt: false, neighbours: [] });
  });
  it('reconstructs an unbuilt neighbour surface with the same overrides and samples as the build', async () => {
    const root = mkdtempSync(join(tmpdir(), 'tilekit-edge-'));
    const dirs = { world: join(root, 'world'), features: join(root, 'features'), terrain: join(root, 'terrain'), tiles: join(root, 'tiles') };
    const id = 'x11_y10';
    for (const d of [join(dirs.world, 'tiles', id), dirs.features, dirs.terrain]) mkdirSync(d, { recursive: true });
    const features = [building('a400001', -5, 290, 30, 20), road('w400001', 'residential', [[30, 200], [30, 400]])];
    const raw = flatHeight();
    for (let i = 0; i < raw.length; i++) raw[i] = raw[i]! - i % 65;
    writeFileSync(join(dirs.features, `${id}.geojsonl`), features.map((f) => JSON.stringify(f)).join('\n'));
    writeFileSync(join(dirs.world, 'tiles', id, 'overrides.json'), JSON.stringify({ roads: { w400001: { width: 12 } } }));
    writeFileSync(join(dirs.terrain, `${id}.f32`), new Uint8Array(raw.buffer));
    const before = loadCheckInput(FIXTURE_ID, dirs).neighbours[0]!;
    await buildTile(id, { worldDir: dirs.world, featuresDir: dirs.features, terrainDir: dirs.terrain, outDir: join(dirs.tiles, id), quiet: true });
    const after = loadCheckInput(FIXTURE_ID, dirs).neighbours[0]!;
    expect(before.roads).toEqual({ w400001: { width: 12 } });
    expect(after.height).toBeDefined();
    expect(after.height).not.toEqual(raw);
    expect(before.height).toEqual(after.height);
    writeFileSync(join(dirs.world, 'tiles', id, 'overrides.json'), JSON.stringify({ roads: { w400001: { remove: true } } }));
    expect(loadCheckInput(FIXTURE_ID, dirs).neighbours[0]!.height).toEqual(raw);
  });
});
