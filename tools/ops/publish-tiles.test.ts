/**
 * The publish workflow's tile script, run against a stand-in for the pipeline: which tiles it builds, validates and
 * uploads, what it leaves for the manifest, and when it stops.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SCRIPT = resolve(import.meta.dirname, 'publish-tiles.sh');

/** A 4 x 3 world: the middle row and x00_y00 are content, the rest terrain, x03_y02 is outside the valley. */
const KINDS: Record<string, string> = {
  x00_y00: 'content', x01_y00: 'terrain', x02_y00: 'terrain', x03_y00: 'terrain',
  x00_y01: 'content', x01_y01: 'content', x02_y01: 'content', x03_y01: 'content',
  x00_y02: 'terrain', x01_y02: 'terrain', x02_y02: 'terrain', x03_y02: 'empty',
};

interface Run { code: number; out: string; calls: string[]; built: string[] }

/** Run the script with a pipeline that records each call, makes dist/tiles/<id> on build, and fails where `fail` says (`<command>:<tile>`). */
function run(args: string[], fail: string[] = []): Run {
  const dir = mkdtempSync(join(tmpdir(), 'publish-tiles-'));
  const state = join(dir, 'state'), dist = join(dir, 'dist'), calls = join(dir, 'calls.txt');
  mkdirSync(state);
  writeFileSync(join(state, 'partition-summary.json'), JSON.stringify({ tiles: Object.fromEntries(Object.entries(KINDS).map(([k, kind]) => [k, { kind }])) }));
  const stub = join(dir, 'pipeline.sh');
  writeFileSync(stub, `#!/bin/bash
echo "$*" >> "${calls}"
for f in $FAIL; do [ "$f" = "$1:$2" ] && exit 1; done
[ "$1" = build ] && mkdir -p "${dist}/tiles/$2"
exit 0
`, { mode: 0o755 });
  const r = spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, WORLD_BASE_URL: 'https://world.test/', PIPELINE: stub, STATE: state, DIST: dist, FAIL: fail.join(' '), P: '2', RETRY_WAIT_S: '0' } });
  const lines = existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : [];
  const built = Object.keys(KINDS).filter((t) => existsSync(join(dist, 'tiles', t))).sort();
  return { code: r.status ?? -1, out: r.stdout + r.stderr, calls: lines, built };
}
const of = (r: Run, cmd: string): string[] => r.calls.filter((c) => c.startsWith(`${cmd} `)).map((c) => c.split(' ')[1]!).sort();

describe('publish-tiles.sh', () => {
  it('builds a changed tile with the neighbours that exist, and validates, uploads and keeps only the tile', () => {
    const r = run(['changed', 'x00_y00']);
    expect(r.code).toBe(0);
    expect(of(r, 'build')).toEqual(['x00_y00', 'x00_y01', 'x01_y00', 'x01_y01']);
    expect(of(r, 'fetch-inputs')).toEqual(of(r, 'build'));
    expect(of(r, 'validate')).toEqual(['x00_y00']);
    expect(of(r, 'upload').filter((t) => t !== '--manifest')).toEqual(['x00_y00']);
    expect(r.built).toEqual(['x00_y00']); // the neighbours were built for the seam check only
    expect(r.calls.slice(-2)).toEqual(['manifest --merge https://world.test/manifest.json', 'upload --manifest']);
  });

  it('builds every neighbour before it validates any tile', () => {
    const r = run(['changed', 'x01_y01', 'x02_y01']);
    const firstValidate = r.calls.findIndex((c) => c.startsWith('validate '));
    const lastBuild = r.calls.map((c) => c.startsWith('build ')).lastIndexOf(true);
    expect(lastBuild).toBeLessThan(firstValidate);
    expect(of(r, 'build').length).toBe(12 - 1); // the whole world but the empty tile
  });

  it('publishes the tiles that pass, drops the build of one that fails validation, and exits 1', () => {
    const r = run(['changed', 'x01_y01', 'x02_y01'], ['validate:x02_y01']);
    expect(r.code).toBe(1);
    expect(of(r, 'upload').filter((t) => t !== '--manifest')).toEqual(['x01_y01']);
    expect(r.built).toEqual(['x01_y01']);
    expect(r.calls).toContain('upload --manifest');
    expect(r.out).toContain('not published (they keep their published build): x02_y01');
  });

  it('does not change the manifest when no tile passes', () => {
    const r = run(['changed', 'x01_y01'], ['build:x01_y01']);
    expect(r.code).toBe(1);
    expect(of(r, 'validate')).toEqual([]);
    expect(r.calls.some((c) => c.startsWith('manifest'))).toBe(false);
    expect(r.built).toEqual([]);
  });

  it('tries a failed upload again and gives up on the tile after three more rounds', () => {
    const r = run(['changed', 'x01_y01', 'x03_y01'], ['upload:x03_y01']);
    expect(r.code).toBe(1);
    expect(r.calls.filter((c) => c === 'upload x03_y01').length).toBe(4);
    expect(r.calls.filter((c) => c === 'upload x01_y01').length).toBe(1);
    expect(r.built).toEqual(['x01_y01']);
  });

  it('with all, takes content and terrain tiles and leaves the rest', () => {
    const r = run(['all']);
    expect(r.code).toBe(0);
    expect(of(r, 'validate').length).toBe(11);
    expect(of(r, 'validate')).not.toContain('x03_y02');
    expect(r.built.length).toBe(11);
  });

  it('with all, stops before validate and publishes nothing when more than a tenth of the builds fail', () => {
    const r = run(['all'], ['build:x00_y00', 'build:x01_y00']);
    expect(r.code).toBe(1);
    expect(of(r, 'validate')).toEqual([]);
    expect(r.calls.some((c) => c.startsWith('upload'))).toBe(false);
    expect(r.out).toContain('more than 10 %');
  });

  it('with all, goes on past one failure in eleven', () => {
    const r = run(['all'], ['validate:x00_y00']);
    expect(r.code).toBe(1);
    expect(of(r, 'upload').filter((t) => t !== '--manifest').length).toBe(10);
    expect(r.calls).toContain('upload --manifest');
  });

  it('ignores a tile name that is not in the world', () => {
    const r = run(['changed', 'x09_y09']);
    expect(r.code).toBe(0);
    expect(r.calls).toEqual([]);
  });
});
