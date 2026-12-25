/** Tests for the first-frame chunk rule (firstFrame.ts). */
import { describe, expect, it } from 'vitest';
import { FIRST_FRAME, firstFrameName } from './firstFrame.ts';

const links: Record<string, string[]> = {
  '/main.ts': ['/a.ts', '\0vite/preload-helper.js'],
  '/a.ts': ['/b.ts', '/kit/paperkit-cards.js', '/main.ts'],
};
const ctx = { getModuleInfo: (id: string) => ({ importedIds: links[id] ?? [] }) };

describe('firstFrameName', () => {
  const name = firstFrameName('/main.ts', /paperkit-cards\.js$/);

  it('takes what main reaches through static imports', () => {
    expect(name('/a.ts', ctx)).toBe(FIRST_FRAME);
    expect(name('/b.ts', ctx)).toBe(FIRST_FRAME);
  });

  it('leaves out main, the preload helper, the re-exported part and a module that nothing reaches', () => {
    for (const id of ['/main.ts', '\0vite/preload-helper.js', '/kit/paperkit-cards.js', '/late.ts']) expect(name(id, ctx)).toBeNull();
  });
});
