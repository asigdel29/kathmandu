// Exercise the public tile commands in a private checkout with no world host or cached builds.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { FIXTURE_ID, FIXTURE_NOTES, building, fixtureFeatures, fixtureProps, flatHeight } from '../tilekit/fixture.ts';

/** A pipeline with isolated data and output paths. Share only the dependencies and the style tables. */
function checkout() {
  const root = mkdtempSync(join(tmpdir(), 'tilekit-cli-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const source = resolve(import.meta.dirname, '../..');
  const pipeline = join(root, 'packages/pipeline');
  const tile = join(root, 'world/tiles', FIXTURE_ID);
  const dist = join(root, 'dist/tiles', FIXTURE_ID);
  for (const dir of [tile, pipeline, join(root, 'data/features'), join(root, 'data/terrain')]) mkdirSync(dir, { recursive: true });
  cpSync(join(source, 'src'), join(pipeline, 'src'), { recursive: true });
  symlinkSync(join(source, 'node_modules'), join(pipeline, 'node_modules'), 'dir');
  symlinkSync(resolve(source, '../../world/style'), join(root, 'world/style'), 'dir');
  const features = [...fixtureFeatures(), building('a200005', 100, 100, 10, 10)];
  writeFileSync(join(root, `data/features/${FIXTURE_ID}.geojsonl`), features.map((f) => JSON.stringify(f)).join('\n'));
  writeFileSync(join(root, `data/terrain/${FIXTURE_ID}.f32`), new Uint8Array(flatHeight().buffer));
  writeFileSync(join(tile, 'overrides.json'), '{}');
  writeFileSync(join(tile, 'props.extra.json'), JSON.stringify({ props: fixtureProps() }));
  writeFileSync(join(tile, 'tile.md'), FIXTURE_NOTES);
  const cli = (...args: string[]) => spawnSync('bun', [join(pipeline, 'src/cli.ts'), ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, WORLD_BASE_URL: '' } });
  return { root, cli, tile, dist };
}

it('does not write a starter without a build or for a terrain-only tile', () => {
  const { root, cli } = checkout();
  const id = 'x11_y10';
  writeFileSync(join(root, `data/features/${id}.geojsonl`), '');
  writeFileSync(join(root, `data/terrain/${id}.f32`), new Uint8Array(flatHeight().buffer));
  const start = () => cli('new-tile', id, '--no-fetch', '--no-build');
  expect(start().status).toBe(1);
  expect(cli('build', id).status).toBe(0);
  expect(start().status).toBe(1);
  expect(existsSync(join(root, 'world/tiles', id))).toBe(false);
  // Four buildings and two roads fall short of the content thresholds even when the notes and props pass.
  writeFileSync(join(root, `data/features/${FIXTURE_ID}.geojsonl`), fixtureFeatures().map((f) => JSON.stringify(f)).join('\n'));
  expect(cli('build', FIXTURE_ID).status).toBe(0);
  expect(cli('tile-pr', FIXTURE_ID).status).toBe(1);
}, 20_000);

it('writes a useful summary even on failure and quotes only current, valid builds in a pull request', () => {
  const { root, cli, tile, dist } = checkout();
  expect(cli('tile-pr', FIXTURE_ID).status).toBe(1);
  expect(cli('build', FIXTURE_ID).status).toBe(0);
  expect(cli('new-tile', FIXTURE_ID, '--no-fetch', '--no-build', '--no-files').status).toBe(0);
  expect(cli('tile-pr', FIXTURE_ID).status).toBe(0);
  const body = join(dist, 'pr-body.md');
  expect(readFileSync(body, 'utf8').trimEnd()).toMatch(/OK x10_y10\n```$/);
  rmSync(body);
  const heightPath = join(dist, 'height.f32');
  const height = readFileSync(heightPath);
  // One sample away from every prop: the prop rules still pass, so only the comparison with the inputs can tell.
  const stale = flatHeight();
  stale[2 * 65 + 2] = stale[2 * 65 + 2]! + 1;
  writeFileSync(heightPath, new Uint8Array(stale.buffer));
  expect(cli('tile-pr', FIXTURE_ID).status).toBe(1);
  writeFileSync(heightPath, height);
  writeFileSync(join(tile, 'overrides.json'), '{"defaultLevels": 4}');
  expect(cli('tile-pr', FIXTURE_ID).status).toBe(1);
  writeFileSync(join(tile, 'overrides.json'), '{}');
  rmSync(join(dist, 'roads.glb'));
  expect(cli('tile-pr', FIXTURE_ID).status).toBe(1);
  expect(existsSync(body)).toBe(false);
  // The build is current and valid, so only the failed check stands in the way.
  writeFileSync(join(tile, 'tile.md'), 'Missing sections');
  expect(cli('build', FIXTURE_ID).status).toBe(0);
  expect(cli('tile-pr', FIXTURE_ID).status).toBe(1);
  expect(existsSync(body)).toBe(false);
  const checked = cli('check', FIXTURE_ID, '--summary', 'summary.md', '--json');
  expect(checked.status).toBe(1);
  expect(JSON.parse(checked.stdout)).toMatchObject({ ok: false });
  expect(readFileSync(join(root, 'summary.md'), 'utf8')).toContain('ERR `notes.heading`');
}, 20_000);

it('checks only branch changes and local edits, not later changes to the base, and sees both sides of a move', () => {
  const { root, cli, tile } = checkout();
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=fixture', ...args], { cwd: root });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(root, 'README.md'), 'notes');
  git('add', 'README.md', 'world/tiles');
  git('commit', '-qm', 'base');
  git('branch', 'tile');
  writeFileSync(join(tile, 'tile.md'), 'another change on main');
  git('commit', '-qam', 'other change');
  git('switch', '-q', 'tile');
  const changed = () => JSON.parse(cli('check', '--all-changed', 'main', '--json').stdout).tiles;
  expect(changed()).toEqual([]);
  expect(cli('check', '--all-changed', 'main', '--fetch-neighbours', '--summary', 'summary.md').status).toBe(0);
  expect(existsSync(join(root, 'summary.md'))).toBe(false);
  writeFileSync(join(tile, 'tile.md'), 'local change');
  expect(changed()).toMatchObject([{ id: FIXTURE_ID }]);
  git('config', 'core.quotePath', 'true');
  writeFileSync(join(tile, 'चोक.md'), 'note');
  git('add', 'world/tiles');
  git('commit', '-qm', 'tile');
  const scope = () => cli('scope-check', '--base', 'main', '--labels', '["tile"]').status;
  expect(scope()).toBe(0);
  git('mv', 'README.md', `world/tiles/${FIXTURE_ID}/notes.md`);
  git('commit', '-qm', 'move');
  expect(scope()).toBe(1);
  rmSync(tile, { recursive: true });
  expect(changed()).toEqual([]);
}, 20_000);
