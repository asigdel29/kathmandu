import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodePng } from './diff.ts';
import { copyReferences, pickReferences } from './refs.ts';

describe('pickReferences', () => {
  it('takes the gate frames the run stored and names the ones it did not', () => {
    expect(pickReferences(['a.png', 'b.png', 'notes.txt', 'z.png'], ['a', 'b', 'c'])).toEqual({ copy: ['a', 'b'], missing: ['c'] });
  });
});

describe('copyReferences', () => {
  it('copies <from>/reference/<platform>/*.png of the gate frames into the reference folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'look-refs-test-'));
    try {
      const src = join(root, 'run', 'reference', 'linux-swiftshader');
      mkdirSync(src, { recursive: true });
      const png = encodePng({ width: 1, height: 1, data: new Uint8Array([1, 2, 3, 255]) });
      writeFileSync(join(src, 'test-card.png'), png);
      const dest = join(root, 'refs');
      const r = copyReferences(join(root, 'run'), dest, 'linux-swiftshader', ['test-card', 'thamel-night']);
      expect(r).toEqual({ copy: ['test-card'], missing: ['thamel-night'] });
      expect(readFileSync(join(dest, 'linux-swiftshader', 'test-card.png')).equals(png)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
