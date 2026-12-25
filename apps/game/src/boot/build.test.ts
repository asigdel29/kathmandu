// Tests of the build name that the page gives (build.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOf } from './build.ts';

describe('buildOf', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('reads the name from the page, and gives none without a page or a name', () => {
    expect(buildOf()).toBe('');
    vi.stubGlobal('document', { querySelector: (q: string) => (q === 'meta[name="ktm-build"]' ? { content: 'b7' } : null) });
    expect(buildOf()).toBe('b7');
    vi.stubGlobal('document', { querySelector: () => null });
    expect(buildOf()).toBe('');
  });
});
