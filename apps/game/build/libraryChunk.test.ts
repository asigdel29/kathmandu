/** Tests for the libraries chunk rule (libraryChunk.ts). */
import { describe, expect, it } from 'vitest';
import { LIBRARIES, libraryName } from './libraryChunk.ts';

const links: Record<string, string[]> = {
  '/src/main.ts': ['/src/game.ts', '/node_modules/three/three.js'],
  '/src/game.ts': ['/src/paper/lib/paperkit-2d.js', '/src/paper/lib/paperkit-cards.js'],
};
const ctx = { getModuleInfo: (id: string) => ({ importedIds: links[id] ?? [] }) };

describe('libraryName', () => {
  const name = libraryName('/src/main.ts', /paperkit-cards\.js$/);

  it('takes the libraries that main reaches through static imports', () => {
    expect(name('/node_modules/three/three.js', ctx)).toBe(LIBRARIES);
    expect(name('/src/paper/lib/paperkit-2d.js', ctx)).toBe(LIBRARIES);
  });

  it("leaves out the game's own code, the re-exported part and a library that nothing reaches", () => {
    for (const id of ['/src/main.ts', '/src/game.ts', '/src/paper/lib/paperkit-cards.js', '/node_modules/rapier/rapier.js']) expect(name(id, ctx)).toBeNull();
  });
});
