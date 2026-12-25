import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

/** What the start never needs: the rigid-body engine (a vehicle asks for it on its own) and the QA pages. */
export const NOT_THE_START = /^(rapier|testScene|propsSheet)(-|$)/;
/** The game itself (`src/main.ts`, which the small entry imports after the first paint) and, with what it imports at once, the code the first frame needs. */
export const GAME = 'main';

/** The part of a build chunk this reads. */
export interface ChunkInfo { fileName: string; name: string; isEntry: boolean; isDynamicEntry: boolean; imports: string[]; code: string }

export interface StartJs {
  /** Code chunks to fetch with the page: the game and every chunk the start uses, reached through a dynamic import (or from one). Not the entry (it has its own tag). */
  preload: string[];
  /** Of those, the ones that are not the first frame's own (the game and what it imports at once): the code that loads after it. */
  late: string[];
  /** Gzipped bytes of everything the start loads: the entry, the preloaded chunks and the workers' scripts. */
  bytes: number;
}

/** Which chunks the start loads and how many bytes they are. */
export function startJs(chunks: readonly ChunkInfo[]): StartJs {
  const byFile = new Map(chunks.map((c) => [c.fileName, c]));
  const isWorker = (c: ChunkInfo) => /Worker$/.test(c.name);
  const skip = (c: ChunkInfo) => NOT_THE_START.test(c.name);
  const closure = (roots: Iterable<string>): Set<string> => {
    const out = new Set<string>();
    const add = (file: string): void => {
      const c = byFile.get(file);
      if (!c || out.has(file) || skip(c)) return;
      out.add(file);
      for (const i of c.imports) add(i);
    };
    for (const r of roots) add(r);
    return out;
  };
  const use = closure(chunks.filter((c) => c.isDynamicEntry && !isWorker(c)).map((c) => c.fileName));
  const core = closure(chunks.filter((c) => c.name === GAME).map((c) => c.fileName));
  const preload = [...use].filter((f) => !byFile.get(f)!.isEntry).sort();
  let bytes = 0;
  for (const c of chunks) if (!skip(c) && (c.isEntry || isWorker(c) || use.has(c.fileName))) bytes += gzipSync(c.code).length;
  return { preload, late: preload.filter((f) => !core.has(f)), bytes };
}

/**
 * The page's first bytes carry the start's code: a modulepreload for every chunk the first frame needs (fetched in parallel from the first
 * bytes of the page, not one dynamic import after another), the names of the chunks the rest of the start needs (the game asks for them the
 * moment the first frame is up), the size of all of it for the loading screen's bar, and the game's stylesheet loaded without blocking the
 * loading screen's first paint. `build` names the deploy: it is here and in no chunk (src/boot/build.ts).
 */
export function bootHtml(html: string, js: StartJs, build: string): string {
  // what the page already preloads (the entry's own static imports) is not asked for twice
  const fresh = js.preload.filter((f) => !html.includes(`href="/${f}"`));
  const links = fresh.filter((f) => !js.late.includes(f)).map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`).join('\n  ');
  const meta = `<meta name="ktm-build" content="${build}">\n  <meta name="ktm-start-js" content="${js.bytes}">\n  <meta name="ktm-start-chunks" content="${fresh.filter((f) => js.late.includes(f)).map((f) => `/${f}`).join(' ')}">`;
  const css = html.replace(/<link rel="stylesheet"( crossorigin)? href="([^"]+)">/g, (_m, cors: string | undefined, href: string) =>
    `<link rel="preload" as="style"${cors ?? ''} href="${href}" onload="this.onload=null;this.rel='stylesheet'"><noscript><link rel="stylesheet" href="${href}"></noscript>`);
  return css.replace('</head>', `  ${meta}\n  ${links}\n</head>`);
}

export function bootHints(build: string): Plugin {
  return {
    name: 'ktm-boot-hints',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const chunks: ChunkInfo[] = [];
        for (const o of Object.values(ctx.bundle)) if (o.type === 'chunk') chunks.push({ fileName: o.fileName, name: o.name, isEntry: o.isEntry, isDynamicEntry: o.isDynamicEntry, imports: o.imports, code: o.code });
        return bootHtml(html, startJs(chunks), build);
      },
    },
  };
}
