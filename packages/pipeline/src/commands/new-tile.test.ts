// Tests for the command line and the starter files of `pipeline new-tile`.
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PropsFile, Overrides } from '@ktm/schema';
import { labelUrl, parseArgs, starterFiles, writeStarterFiles } from './new-tile.ts';
import { tileFacts } from '../tilekit/facts.ts';
import { parseTileNotes } from '../tilekit/notes.ts';
import { FIXTURE_ID, fixtureFeatures, flatHeight } from '../tilekit/fixture.ts';

const facts = tileFacts({ id: FIXTURE_ID, features: fixtureFeatures(), neighbours: [], height: flatHeight(), zone: 'suburb', places: [] });

describe('parseArgs', () => {
  it('reads the tile and the options', () => {
    expect(parseArgs(['x14_y17'])).toEqual({ id: 'x14_y17', fetch: true, build: true, files: true });
    expect(parseArgs(['--no-fetch', 'x14_y17', '--no-build', '--no-files'])).toEqual({ id: 'x14_y17', fetch: false, build: false, files: false });
  });
  it('rejects no tile, two tiles, a bad id and an option it does not know', () => {
    expect(() => parseArgs([])).toThrow(/usage/);
    expect(() => parseArgs(['x14_y17', 'x15_y17'])).toThrow(/usage/);
    expect(() => parseArgs(['thamel'])).toThrow();
    expect(() => parseArgs(['x14_y34'])).toThrow();
    expect(() => parseArgs(['x14_y17', '--fast'])).toThrow(/usage/);
  });
});

describe('labelUrl', () => {
  it('points at the published labels of a tile, and at nothing for a tile the manifest does not have', () => {
    const manifest = { tiles: { x14_y17: { hash: 'ab'.repeat(32) } } };
    expect(labelUrl('https://world.test/', manifest, 'x14_y17')).toBe(`https://world.test/tiles/x14_y17/${'ab'.repeat(32)}/labels.json`);
    expect(labelUrl('https://world.test/', manifest, 'x15_y17')).toBeUndefined();
  });
});

describe('starter files', () => {
  it('follow the schemas, carry the suggested spawns and state no fact', () => {
    const files = starterFiles(facts);
    expect(Overrides.parse(JSON.parse(files['overrides.json']))).toMatchObject({ buildings: {} });
    const props = PropsFile.parse(JSON.parse(files['props.extra.json'])).props;
    expect(props).toHaveLength(facts.spawns.taxi.length + facts.spawns.ped.length);
    const notes = parseTileNotes(files['tile.md'], FIXTURE_ID);
    expect(notes).toMatchObject({ facts: [], hasPois: true, hasHooks: true, pois: [], hooks: [] });
    expect(files['tile.md'].split('\n')[0]).toBe(`# ${FIXTURE_ID} - `);
  });
  it('are written once and never over a file that exists', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'tilekit-new-')), FIXTURE_ID);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'tile.md'), 'kept');
    expect(writeStarterFiles(dir, facts)).toEqual(['overrides.json', 'props.extra.json']);
    expect(readFileSync(join(dir, 'tile.md'), 'utf8')).toBe('kept');
    expect(existsSync(join(dir, 'props.extra.json'))).toBe(true);
    expect(writeStarterFiles(dir, facts)).toEqual([]);
  });
});
