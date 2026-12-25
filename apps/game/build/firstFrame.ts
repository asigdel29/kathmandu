/**
 * Puts the code of the first frame in one chunk. The bundler cuts it into about 30 small files (one for each set of later
 * parts that share a module), and each of them compresses alone and is one more request.
 */

/** The part of a module's record that this reads: the modules that it imports with `import`, not with `import()`. */
export interface ModuleLinks { importedIds: readonly string[] }

/** The chunk's name. It must not be `main`, which is the game's own chunk. */
export const FIRST_FRAME = 'first';

/**
 * The bundler's group rule: a module that `main` reaches through static imports goes in the first-frame chunk. `main` itself
 * keeps its own chunk. Vite's preload helper stays out, because the entry imports it before the loading screen paints.
 * `later` names a module that a static import reaches but that no first-frame code uses (a re-export): it stays out too.
 */
export function firstFrameName(main: string, later: RegExp): (id: string, ctx: { getModuleInfo(id: string): ModuleLinks | null }) => string | null {
  let reached: Set<string> | undefined;
  return (id, ctx) => {
    if (!reached) {
      reached = new Set([main]);
      for (const from of reached) for (const to of ctx.getModuleInfo(from)?.importedIds ?? []) reached.add(to);
      reached.delete(main);
    }
    return reached.has(id) && !id.includes('preload-helper') && !later.test(id) ? FIRST_FRAME : null;
  };
}
