/**
 * The CI step "build and validate changed tiles" must fail when any command of any tile fails. The test takes the
 * step's script from ci.yml and runs it as the runner does (`bash -e`), with a stand-in for `bun`.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW = readFileSync(resolve(import.meta.dirname, '../../.github/workflows/ci.yml'), 'utf8');
/** The `run` block of the step, with the two tiles in place of the expression that lists them. */
const SCRIPT = /- name: build and validate changed tiles\n[\s\S]*?run: \|\n((?: {10}.*\n)+)/.exec(WORKFLOW)![1]!
  .replaceAll('${{ steps.changed.outputs.tiles }}', 'x01_y01 x02_y02');

/** Run the script; the stand-in fails for the one command and tile named by `fail`, for example `build x01_y01`. */
function run(fail = ''): number | null {
  const dir = mkdtempSync(join(tmpdir(), 'ci-tiles-'));
  writeFileSync(join(dir, 'bun'), '#!/bin/bash\n[ "$3 $4" != "$FAIL" ]\n');
  chmodSync(join(dir, 'bun'), 0o755);
  return spawnSync('bash', ['-e', '-c', SCRIPT], { cwd: dir, env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, FAIL: fail } }).status;
}

describe('the build and validate step of ci.yml', () => {
  it('passes when every command of every tile passes', () => {
    expect(run()).toBe(0);
  });
  it.each(['fetch-inputs', 'build', 'validate'])('fails when %s fails, for the first tile and for the last', (command) => {
    expect(run(`${command} x01_y01`)).not.toBe(0);
    expect(run(`${command} x02_y02`)).not.toBe(0);
  });
});
