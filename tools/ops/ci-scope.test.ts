/**
 * The two scripts the CI jobs use to find what a run changed: the base commit of a run, and whether a run
 * changed nothing but tile data (the short path of the test job). Each case builds a small repository.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const BASE = resolve(import.meta.dirname, 'ci-base.sh');
const ONLY = resolve(import.meta.dirname, 'ci-world-data-only.sh');

/** A repository with one commit on `main`. */
function repo(): { dir: string; git: (...a: string[]) => string; write: (path: string, text?: string) => void; commit: (msg: string) => string } {
  const dir = mkdtempSync(join(tmpdir(), 'ci-scope-'));
  const git = (...a: string[]): string => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  const write = (path: string, text = 'x'): void => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  const commit = (msg: string): string => { git('add', '-A'); git('commit', '-q', '-m', msg); return git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'main');
  write('README.md');
  commit('first');
  return { dir, git, write, commit };
}
const run = (script: string, cwd: string, ...args: string[]): string => spawnSync('bash', [script, ...args], { cwd, encoding: 'utf8' }).stdout.trim();

describe('ci-base.sh', () => {
  it('gives the base branch as it is now for a pull request, not the base at the last push', () => {
    const r = repo();
    r.git('checkout', '-q', '-b', 'tile');
    r.write('world/tiles/x01_y01/tile.md');
    r.commit('tile');
    r.git('checkout', '-q', 'main');
    r.write('world/tiles/x09_y09/tile.md'); // another pull request lands after the branch was cut
    const mainNow = r.commit('other tile');
    r.git('merge', '-q', '--no-ff', '-m', 'merge', 'tile'); // what a pull request run checks out
    expect(run(BASE, r.dir, 'pull_request')).toBe(mainNow);
    expect(run(ONLY, r.dir, mainNow)).toBe('true');
  });

  it('gives nothing for a pull request checkout that is not a merge', () => {
    const r = repo();
    expect(run(BASE, r.dir, 'pull_request')).toBe('');
  });

  it('gives the commit before a push, and nothing for a first push or an unknown commit', () => {
    const r = repo();
    const first = r.git('rev-parse', 'HEAD');
    r.write('a.txt');
    r.commit('second');
    expect(run(BASE, r.dir, 'push', first)).toBe(first);
    expect(run(BASE, r.dir, 'push', '0000000000000000000000000000000000000000')).toBe('');
    expect(run(BASE, r.dir, 'push', 'ffffffffffffffffffffffffffffffffffffffff')).toBe('');
    expect(run(BASE, r.dir, 'push')).toBe('');
  });
});

describe('ci-world-data-only.sh', () => {
  const changed = (files: string[]): string => {
    const r = repo();
    const base = r.git('rev-parse', 'HEAD');
    for (const f of files) r.write(f);
    r.commit('change');
    return run(ONLY, r.dir, base);
  };

  it('is true for the data files of one tile or of several', () => {
    expect(changed(['world/tiles/x14_y17/overrides.json', 'world/tiles/x14_y17/props.extra.json', 'world/tiles/x14_y17/tile.md'])).toBe('true');
    expect(changed(['world/tiles/x01_y02/tile.md', 'world/tiles/x03_y04/tile.md'])).toBe('true');
  });

  it('is false when anything else changed with them', () => {
    expect(changed(['world/tiles/x14_y17/tile.md', 'apps/game/src/main.ts'])).toBe('false');
    expect(changed(['world/tiles/x14_y17/tile.md', 'world/heroes/dharahara/paper.json'])).toBe('false');
    expect(changed(['world/tiles/x14_y17/tile.md', '.github/workflows/ci.yml'])).toBe('false');
    expect(changed(['world/tiles/x14_y17/notes.ts'])).toBe('false');
    expect(changed(['world/tiles/x14_y17/sub/tile.md'])).toBe('false');
    expect(changed(['world/tiles/README.md'])).toBe('false');
    expect(changed(['world/vehicles.json'])).toBe('false');
  });

  it('is false with no base, an unknown base or no change: in doubt the full path runs', () => {
    const r = repo();
    expect(run(ONLY, r.dir)).toBe('false');
    expect(run(ONLY, r.dir, 'ffffffffffffffffffffffffffffffffffffffff')).toBe('false');
    expect(run(ONLY, r.dir, r.git('rev-parse', 'HEAD'))).toBe('false');
  });
});
