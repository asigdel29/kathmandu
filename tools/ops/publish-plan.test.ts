/**
 * The publish workflow's plan and its wait for the app deploy, run in a scratch repository: which commit the changes are
 * counted from, which tiles and landmarks they name, when a full rebuild is reported, and when the manifest must wait.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PLAN = resolve(import.meta.dirname, 'publish-plan.sh');
const WAIT = resolve(import.meta.dirname, 'wait-app-deploy.sh');
const APP_WORKFLOW = resolve(import.meta.dirname, '../../.github/workflows/app.yml');
const GAME_SRC = resolve(import.meta.dirname, '../../apps/game');

/** A scratch repository with the app workflow of this one; `commit` writes the files and returns the new commit. */
function repo(): { dir: string; commit(files: Record<string, string | null>): string } {
  const dir = mkdtempSync(join(tmpdir(), 'publish-plan-'));
  const git = (...args: string[]): string => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git('init', '-q', '-b', 'main');
  const commit = (files: Record<string, string | null>): string => {
    for (const [path, text] of Object.entries(files)) {
      if (text === null) { rmSync(join(dir, path)); continue; }
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    git('add', '-A');
    git('commit', '-q', '-m', 'c');
    return git('rev-parse', 'HEAD');
  };
  return { dir, commit };
}

const VERSION = (n: number): string => `export const TILE_SIZE_M = 800;\nexport const PIPELINE_VERSION = ${n};\n`;
const FIRST = { '.github/workflows/app.yml': readFileSync(APP_WORKFLOW, 'utf8'), 'packages/geo/src/constants.ts': VERSION(8), 'world/tiles/x01_y01/overrides.json': '{}' };

/** The plan of the scratch repository's HEAD, as an object. */
function plan(dir: string, env: Record<string, string> = {}): Record<string, string> {
  const r = spawnSync('bash', [PLAN], { cwd: dir, encoding: 'utf8', env: { ...process.env, SHA: '', EVENT_BEFORE: '', LAST_PUBLISHED: '', ALL: '', ...env } });
  if (r.status !== 0) throw new Error(`plan exit ${r.status}: ${r.stderr}`);
  return Object.fromEntries(r.stdout.trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
}

describe('publish-plan.sh', () => {
  it('names the tiles and landmarks that the push changed', () => {
    const r = repo();
    const a = r.commit(FIRST);
    r.commit({ 'world/tiles/x07_y15/overrides.json': '{"a":1}', 'world/tiles/x01_y01/props.extra.json': '{}', 'world/heroes/asan-chowk/hero.json': '{}', 'world/heroes/heroes.json': '[]' });
    expect(plan(r.dir, { EVENT_BEFORE: a })).toEqual({ mode: 'changed', tiles: 'x01_y01 x07_y15', heroes: 'asan-chowk', app: 'true', rebuild: '', before: a });
  });

  it('counts from the last published commit, so the tiles of a run that failed or was cancelled are taken again', () => {
    const r = repo();
    const a = r.commit(FIRST);
    const b = r.commit({ 'world/tiles/x02_y02/overrides.json': '{}' });
    r.commit({ 'world/tiles/x03_y03/overrides.json': '{}' });
    expect(plan(r.dir, { EVENT_BEFORE: b, LAST_PUBLISHED: a }).tiles).toBe('x02_y02 x03_y03');
    expect(plan(r.dir, { EVENT_BEFORE: b }).tiles).toBe('x03_y03');
  });

  it('falls back to the commit before the push, then to the parent, when a commit is not in the history', () => {
    const r = repo();
    const a = r.commit(FIRST);
    const b = r.commit({ 'world/tiles/x02_y02/overrides.json': '{}' });
    r.commit({ 'world/tiles/x03_y03/overrides.json': '{}' });
    const gone = 'a'.repeat(40), zero = '0'.repeat(40);
    expect(plan(r.dir, { EVENT_BEFORE: a, LAST_PUBLISHED: gone }).before).toBe(a);
    expect(plan(r.dir, { EVENT_BEFORE: zero, LAST_PUBLISHED: '' }).before).toBe(b);
    expect(plan(r.dir, { EVENT_BEFORE: zero }).tiles).toBe('x03_y03');
  });

  it('plans the first commit of a repository', () => {
    const r = repo();
    r.commit(FIRST);
    expect(plan(r.dir, { EVENT_BEFORE: '0'.repeat(40) }).tiles).toBe('x01_y01');
  });

  it('leaves out a name that is not a tile id or a landmark slug', () => {
    const r = repo();
    const a = r.commit(FIRST);
    r.commit({ 'world/tiles/README.md': 'x', 'world/tiles/$(touch pwned)/overrides.json': '{}', 'world/tiles/x1_y1;id/a.json': '{}', 'world/tiles/x04_y04/overrides.json': '{}', 'world/heroes/$(id)/hero.json': '{}', 'world/heroes/Bad Name/hero.json': '{}' });
    const p = plan(r.dir, { EVENT_BEFORE: a });
    expect(p.tiles).toBe('x04_y04');
    expect(p.heroes).toBe('');
  });

  it('takes a tile whose folder was removed, and no landmark that was removed', () => {
    const r = repo();
    const a = r.commit({ ...FIRST, 'world/heroes/old/hero.json': '{}' });
    r.commit({ 'world/tiles/x01_y01/overrides.json': null, 'world/heroes/old/hero.json': null });
    const p = plan(r.dir, { EVENT_BEFORE: a });
    expect(p.tiles).toBe('x01_y01');
    expect(p.heroes).toBe('');
  });

  it('does not rebuild the world for a pipeline change that keeps PIPELINE_VERSION', () => {
    const r = repo();
    const a = r.commit(FIRST);
    r.commit({ 'packages/pipeline/src/build/tile.ts': 'x', 'packages/schema/src/index.ts': 'x', 'packages/geo/src/constants.ts': `${VERSION(8)}// a comment\n` });
    const p = plan(r.dir, { EVENT_BEFORE: a });
    expect(p.mode).toBe('changed');
    expect(p.rebuild).toBe('');
  });

  it('reports a full rebuild for the push that changes PIPELINE_VERSION, and does not start it', () => {
    const r = repo();
    const a = r.commit(FIRST);
    r.commit({ 'packages/geo/src/constants.ts': VERSION(9), 'world/tiles/x05_y05/overrides.json': '{}' });
    expect(plan(r.dir, { EVENT_BEFORE: a })).toMatchObject({ mode: 'changed', tiles: 'x05_y05', rebuild: 'push' });
  });

  it('reports the rebuild as earlier when PIPELINE_VERSION changed before this push', () => {
    const r = repo();
    const a = r.commit(FIRST);
    const b = r.commit({ 'packages/geo/src/constants.ts': VERSION(9) });
    r.commit({ 'world/tiles/x05_y05/overrides.json': '{}' });
    expect(plan(r.dir, { EVENT_BEFORE: b, LAST_PUBLISHED: a }).rebuild).toBe('range');
    expect(plan(r.dir, { EVENT_BEFORE: b, LAST_PUBLISHED: b }).rebuild).toBe('');
  });

  it('with ALL, plans every tile', () => {
    const r = repo();
    const a = r.commit(FIRST);
    r.commit({ 'packages/geo/src/constants.ts': VERSION(9), 'world/tiles/x05_y05/overrides.json': '{}' });
    expect(plan(r.dir, { EVENT_BEFORE: a, ALL: 'true' })).toMatchObject({ mode: 'all', tiles: '', rebuild: '' });
  });

  it('says the app changed for each file the app workflow deploys on, and not for a tile', () => {
    const r = repo();
    let before = r.commit(FIRST);
    for (const path of ['apps/game/src/main.ts', 'packages/geo/src/index.ts', 'packages/schema/src/index.ts', 'world/missions/first.json', 'world/vehicles.json', 'world/style/palette.json', 'world/heroes/asan-chowk/paper.json', 'world/heroes/heroes.json', 'bun.lock']) {
      const next = r.commit({ [path]: 'x' });
      expect(plan(r.dir, { EVENT_BEFORE: before }).app, path).toBe('true');
      before = next;
    }
    r.commit({ 'world/tiles/x05_y05/overrides.json': '{"b":2}', 'packages/pipeline/src/cli.ts': 'x', 'docs/a.md': 'x' });
    expect(plan(r.dir, { EVENT_BEFORE: before }).app).toBe('');
  });

  it('says the app changed when the list of the app workflow cannot be read', () => {
    const r = repo();
    const a = r.commit(FIRST);
    r.commit({ '.github/workflows/app.yml': 'name: app\non: push\n', 'docs/a.md': 'x' });
    expect(plan(r.dir, { EVENT_BEFORE: a }).app).toBe('true');
  });

  it('stops when the commit is not in the checkout', () => {
    const r = repo();
    r.commit(FIRST);
    const out = spawnSync('bash', [PLAN], { cwd: r.dir, encoding: 'utf8', env: { ...process.env, SHA: 'b'.repeat(40) } });
    expect(out.status).toBe(1);
    expect(out.stdout).toBe('');
  });
});

describe('the app workflow', () => {
  it('deploys on every world file that the app bundles', () => {
    // every `world/...` file that a module of the app imports or globs from outside apps/
    const grep = spawnSync('grep', ['-rhoE', "(\\.\\./)+world/[A-Za-z0-9_*./-]+\\.json", GAME_SRC, '--include=*.ts', '--exclude=*.test.ts', '--exclude-dir=node_modules', '--exclude-dir=dist'], { encoding: 'utf8' });
    const bundled = [...new Set(grep.stdout.trim().split('\n').map((p) => p.replace(/^(\.\.\/)+/, '')))].sort();
    expect(bundled).toContain('world/style/palette.json');
    expect(bundled).toContain('world/heroes/*/paper.json');
    const r = repo();
    let before = r.commit(FIRST);
    for (const path of bundled) {
      const next = r.commit({ [path.replace('*', 'one')]: `"${path}"` });
      expect(plan(r.dir, { EVENT_BEFORE: before }).app, path).toBe('true');
      before = next;
    }
  });
});

/** Run the wait with a stand-in for `gh` that answers one line of `answers` for each call (the last line stays). */
function wait(dir: string, answers: string[], env: Record<string, string>): { code: number; out: string; asked: number; args: string } {
  const bin = mkdtempSync(join(tmpdir(), 'publish-gh-'));
  const queue = join(bin, 'answers.txt'), asked = join(bin, 'asked.txt');
  writeFileSync(queue, answers.join('\n') + '\n');
  writeFileSync(join(bin, 'gh'), `#!/bin/bash
echo "$*" >> "${asked}"
line=$(head -1 "${queue}")
[ "$(wc -l < "${queue}")" -gt 1 ] && { tail -n +2 "${queue}" > "${queue}.next"; mv "${queue}.next" "${queue}"; }
[ "$line" = FAIL ] && exit 1
[ "$line" = NONE ] || echo "$line"
`, { mode: 0o755 });
  const r = spawnSync('bash', [WAIT], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, REPO: 'o/r', WAIT_S: '0', TRIES: '5', APP_CHANGED: '', ...env } });
  const calls = readFileSync(asked, 'utf8').trim().split('\n');
  return { code: r.status ?? -1, out: r.stdout + r.stderr, asked: calls.length, args: calls[0]! };
}

describe('wait-app-deploy.sh', () => {
  const r = repo();
  const a = r.commit(FIRST);
  const b = r.commit({ 'apps/game/src/main.ts': 'x' });
  const newer = 'c'.repeat(40);

  it('asks for the newest run of the app workflow on main', () => {
    const w = wait(r.dir, [`completed success ${b}`], { BEFORE: a });
    expect(w.code).toBe(0);
    expect(w.asked).toBe(1);
    expect(w.args).toContain('run list --repo o/r --workflow app --branch main --limit 1');
    expect(w.out).toContain(`app deployed (${b})`);
  });

  it('waits for a deploy that is in progress', () => {
    const w = wait(r.dir, [`queued null ${b}`, `in_progress null ${b}`, `completed success ${b}`], { BEFORE: a, APP_CHANGED: 'true' });
    expect(w.code).toBe(0);
    expect(w.asked).toBe(3);
  });

  it('stops when the deploy failed or was cancelled by a person', () => {
    for (const end of ['failure', 'cancelled', 'timed_out']) {
      const w = wait(r.dir, [`completed ${end} ${b}`], { BEFORE: a, APP_CHANGED: 'true' });
      expect(w.code).toBe(1);
      expect(w.out).toContain(`ended as ${end}: the manifest is not published`);
    }
  });

  it('follows the deploy of a newer push when that push cancelled the deploy of this one', () => {
    const w = wait(r.dir, [`in_progress null ${b}`, `in_progress null ${newer}`, `completed success ${newer}`], { BEFORE: a, APP_CHANGED: 'true' });
    expect(w.code).toBe(0);
    expect(w.out).toContain(`app deployed (${newer})`);
  });

  it('goes on when the app did not change since the last publish, whatever the old deploy ended as', () => {
    for (const run of [`completed success ${a}`, `completed failure ${a}`, `completed success ${b}`]) {
      const w = wait(r.dir, [run], { BEFORE: b });
      expect(w.code).toBe(0);
      expect(w.asked).toBe(1);
    }
  });

  it('goes on when the app workflow never ran and the app did not change', () => {
    expect(wait(r.dir, ['NONE'], { BEFORE: a }).code).toBe(0);
  });

  it('waits for the deploy of this push to be listed when the app changed', () => {
    const w = wait(r.dir, ['NONE', `completed success ${a}`, `in_progress null ${b}`, `completed success ${b}`], { BEFORE: a, APP_CHANGED: 'true' });
    expect(w.code).toBe(0);
    expect(w.asked).toBe(4);
  });

  it('stops after the last try when the app changed and no deploy of it is listed', () => {
    const w = wait(r.dir, [`completed success ${a}`], { BEFORE: a, APP_CHANGED: 'true' });
    expect(w.code).toBe(1);
    expect(w.asked).toBe(5);
    expect(w.out).toContain('the app deploy of this push is not listed');
  });

  it('tries again when the list of runs cannot be read, and stops when it never can', () => {
    expect(wait(r.dir, ['FAIL', 'FAIL', `completed success ${b}`], { BEFORE: a }).code).toBe(0);
    const w = wait(r.dir, ['FAIL'], { BEFORE: a });
    expect(w.code).toBe(1);
    expect(w.out).toContain('the list of runs was not read');
  });

  it('stops when the deploy does not finish in the time', () => {
    const w = wait(r.dir, [`in_progress null ${b}`], { BEFORE: a, APP_CHANGED: 'true' });
    expect(w.code).toBe(1);
    expect(w.out).toContain(`the app deploy of ${b} is in_progress`);
  });
});
