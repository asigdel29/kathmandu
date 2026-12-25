// The road mask of a manifest: made from the nav files it points at, named by its bytes, and uploaded before the manifest.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { readRoadFlat } from '@ktm/geo/road-mask';
import type { Manifest } from '@ktm/schema';
import { writeManifest } from '../commands/manifest.ts';
import { manifestUploads } from '../commands/upload.ts';
import { addRoadMask, roadMask } from './roadflat.ts';

const HASH = 'b'.repeat(64);
const nav = { nodes: [{ id: 'n_0_0', x: 0, y: 0, z: 400, border: true }, { id: 'n_8000_4000', x: 800, y: 0, z: 400, border: true }], edges: [{ from: 'n_0_0', to: 'n_8000_4000', cls: 'residential', lanes: 1, oneway: false, speed: 20, width: 6 }] };
const manifest = (): Manifest => ({ version: 1, generatedAt: '2026-12-25T00:00:00Z', tileSize: 800, baseUrl: 'https://example.org/', grid: { cols: 1, rows: 1, xMin: 0, zMax: 0 }, tiles: { x10_y10: { hash: HASH, kind: 'content', zone: 'suburb', buildings: 0 } }, heroes: {} });
const host = async (url: string) => (url === `https://example.org/tiles/x10_y10/${HASH}/nav.json` ? new Response(JSON.stringify(nav)) : new Response('', { status: 404 }));

describe('road mask of a manifest', () => {
  it('reads the published nav files, and writes a file that the manifest names and the upload sends first', async () => {
    const dist = mkdtempSync(`${tmpdir()}/ktm-mask-`), m = manifest();
    await addRoadMask(m, `${dist}/tiles`, dist, host);
    expect(m.roadFlat!.blocks).toBe('1_1');
    const bytes = readFileSync(`${dist}/roadflat/${m.roadFlat!.hash}/1_1.bin`);
    expect(readRoadFlat(bytes)('x10_y10')(400, 400)).toBe(true);
    writeManifest(m, dist);
    expect(manifestUploads(dist).map((i) => i.key)).toEqual([`roadflat/${m.roadFlat!.hash}/1_1.bin`, 'manifest.json', 'manifest.v2.json']);
  });

  it('throws when a nav file cannot be read, so no wrong mask is published', async () => {
    const m = manifest();
    m.tiles.x10_y10!.hash = 'c'.repeat(64);
    await expect(roadMask(m, '/nowhere', host)).rejects.toThrow(/HTTP 404/);
  });
});
