import { describe, expect, it } from 'vitest';
import { bootHtml, startJs, type ChunkInfo } from './bootHints.ts';

const chunk = (fileName: string, over: Partial<ChunkInfo> = {}): ChunkInfo => ({ fileName, name: fileName.replace(/^assets\/|-[^-]+\.js$/g, ''), isEntry: false, isDynamicEntry: false, imports: [], code: `// ${fileName}\n`.repeat(40), ...over });

describe('the start\'s code', () => {
  const chunks = [
    chunk('assets/index-aaa.js', { isEntry: true }),
    chunk('assets/main-mmm.js', { isDynamicEntry: true, imports: ['assets/three-ttt.js'] }),
    chunk('assets/three-ttt.js'),
    chunk('assets/driveKit-bbb.js', { isDynamicEntry: true, imports: ['assets/src-ccc.js', 'assets/three-ttt.js'] }),
    chunk('assets/src-ccc.js'),
    chunk('assets/rapier-ddd.js', { isDynamicEntry: true }),
    chunk('assets/testScene-eee.js', { isDynamicEntry: true, imports: ['assets/src-ccc.js'] }),
    chunk('assets/printWorker-fff.js', { isEntry: true }),
    chunk('assets/streetKit-ggg.js', { isDynamicEntry: true }),
  ];
  const js = startJs(chunks);
  it('preloads the game and every chunk reached by a dynamic import, and what they import, but not the entry, the engine or a QA page', () => {
    expect(js.preload).toEqual(['assets/driveKit-bbb.js', 'assets/main-mmm.js', 'assets/src-ccc.js', 'assets/streetKit-ggg.js', 'assets/three-ttt.js']);
  });
  it('tells the first frame\'s own code (the game and what it imports at once) from the code that loads after it', () => {
    expect(js.late).toEqual(['assets/driveKit-bbb.js', 'assets/src-ccc.js', 'assets/streetKit-ggg.js']);
  });
  it('counts the entry, the preloaded chunks and the workers, not the engine or the QA page', () => {
    const only = startJs(chunks.filter((c) => c.name !== 'rapier' && c.name !== 'testScene'));
    expect(js.bytes).toBe(only.bytes);
    expect(js.bytes).toBeGreaterThan(startJs([chunks[0]!]).bytes * 4);
  });
});

describe('the page', () => {
  const page = '<html><head><meta charset="utf-8"/><link rel="stylesheet" crossorigin href="/assets/index-x.css"></head><body></body></html>';
  const out = bootHtml(page, { preload: ['assets/a.js', 'assets/b.js'], late: ['assets/b.js'], bytes: 4321 }, 'b7');
  it('asks for the first frame\'s chunks with the first bytes, names the late ones for the game to ask for after it, and says how big the code is', () => {
    expect(out).toContain('<link rel="modulepreload" crossorigin href="/assets/a.js">');
    expect(out).not.toContain('<link rel="modulepreload" crossorigin href="/assets/b.js"');
    expect(out).toContain('<meta name="ktm-start-chunks" content="/assets/b.js">');
    expect(out).toContain('<meta name="ktm-build" content="b7">');
    expect(out).toContain('<meta name="ktm-start-js" content="4321">');
  });
  it('loads the stylesheet without blocking the first paint, and keeps it for a browser without scripts', () => {
    expect(out).toContain('rel="preload" as="style" crossorigin href="/assets/index-x.css" onload="this.onload=null;this.rel=\'stylesheet\'"');
    expect(out).toContain('<noscript><link rel="stylesheet" href="/assets/index-x.css"></noscript>');
    expect(out).not.toMatch(/<link rel="stylesheet" crossorigin/);
  });
});

describe('a chunk the page already preloads', () => {
  it('is not asked for twice', () => {
    const page = '<html><head><link rel="modulepreload" crossorigin href="/assets/a.js"></head><body></body></html>';
    const out = bootHtml(page, { preload: ['assets/a.js', 'assets/b.js'], late: ['assets/b.js'], bytes: 1 }, 'b7');
    expect(out.match(/href="\/assets\/a\.js"/g)).toHaveLength(1);
    expect(out).toContain('meta name="ktm-start-chunks" content="/assets/b.js"');
  });
});
