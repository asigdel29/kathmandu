/**
 * Refresh the look gate's stored references: `bun run look:refs`.
 *
 *   bun run look:refs -- --run <id>     take the frames of a `ci / look` run (its look-diff-<id> artifact, through gh)
 *   bun run look:refs -- --from <dir>   take them from a folder that holds reference/<platform>/*.png (a frames/ folder
 *                                       or an artifact downloaded by hand)
 *   --platform NAME                     the reference folder (default linux-swiftshader, the CI runner)
 *
 * The files land in tools/look/reference/<platform>/. Commit them in the pull request that changes the look; the
 * review sees the old and the new frames in the diff of the pull request.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FRAMES } from './frames.ts';

/** Which gate frames a folder of reference files holds. */
export function pickReferences(files: string[], frames: string[]): { copy: string[]; missing: string[] } {
  const have = new Set(files.filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));
  return { copy: frames.filter((f) => have.has(f)), missing: frames.filter((f) => !have.has(f)) };
}

/** Copy <from>/reference/<platform>/<frame>.png into <dest>/<platform>/. */
export function copyReferences(from: string, dest: string, platform: string, frames: string[]): { copy: string[]; missing: string[] } {
  const src = join(from, 'reference', platform);
  const r = pickReferences(existsSync(src) ? readdirSync(src) : [], frames);
  mkdirSync(join(dest, platform), { recursive: true });
  for (const f of r.copy) copyFileSync(join(src, `${f}.png`), join(dest, platform, `${f}.png`));
  return r;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const opt = (n: string) => { const k = argv.indexOf(n); return k >= 0 ? argv[k + 1] : undefined; };
  const run = opt('--run'), platform = opt('--platform') ?? 'linux-swiftshader';
  let from = opt('--from');
  if (!run === !from) { console.error('look:refs: give --run <id> or --from <dir>'); process.exit(1); }
  let tmp: string | undefined;
  if (run) {
    tmp = mkdtempSync(join(tmpdir(), 'look-refs-'));
    const g = spawnSync('gh', ['run', 'download', run, '-n', `look-diff-${run}`, '-D', tmp], { stdio: 'inherit' });
    if (g.status !== 0) { rmSync(tmp, { recursive: true, force: true }); console.error(`look:refs: could not download look-diff-${run}`); process.exit(1); }
    from = tmp;
  }
  const dest = join(dirname(fileURLToPath(import.meta.url)), 'reference');
  const r = copyReferences(from!, dest, platform, FRAMES.map((f) => f.name));
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  for (const f of r.copy) console.log(`look:refs: tools/look/reference/${platform}/${f}.png`);
  if (r.missing.length) console.error(`look:refs: not in the run, kept as they were: ${r.missing.join(', ')}`);
  if (!r.copy.length) process.exit(1);
}
