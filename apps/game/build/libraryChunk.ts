/**
 * Puts the libraries of the first frame in one chunk of their own (three.js and the paper libraries). They seldom change, so a
 * returning player keeps that file over a release; the game's code is in other chunks, which the bundler cuts as before.
 */

/** The part of a module's record that this reads: the modules that it imports with `import`, not with `import()`. */
export interface ModuleLinks { importedIds: readonly string[] }

/** The chunk's name. */
export const LIBRARIES = 'libs';

/** What a library is: an installed package, or a paper library of the game's source (copies that change with their source, seldom). */
const LIBRARY = /\/node_modules\/|\/paper\/lib\//;

/**
 * The bundler's group rule: a library that `main` reaches through static imports goes in the libraries chunk. `later` names a
 * module that a static import reaches but that no first-frame code uses (a re-export): it stays out.
 */
export function libraryName(main: string, later: RegExp): (id: string, ctx: { getModuleInfo(id: string): ModuleLinks | null }) => string | null {
  let reached: Set<string> | undefined;
  return (id, ctx) => {
    if (!reached) {
      reached = new Set([main]);
      for (const from of reached) for (const to of ctx.getModuleInfo(from)?.importedIds ?? []) reached.add(to);
    }
    return reached.has(id) && LIBRARY.test(id) && !later.test(id) ? LIBRARIES : null;
  };
}
