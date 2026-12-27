import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A worker that keeps what it is sent, so a test answers it when it likes. */
class FakeWorker {
  static all: FakeWorker[] = [];
  sent: { id: number; job: { kind: string; name?: string } }[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { FakeWorker.all.push(this); }
  postMessage(m: { id: number; job: { kind: string; name?: string } }): void { this.sent.push(m); }
  terminate(): void { /* nothing */ }
  answer(id: number): void { this.onmessage?.({ data: { id, records: [], ms: 1 } }); }
}

const load = async () => {
  vi.resetModules();
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', () => undefined);
  vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  return (await import('./service.ts')).prints;
};
const job = (name: string) => ({ kind: 'creature', name }) as unknown as Parameters<Awaited<ReturnType<typeof load>>['prepare']>[0];

describe('the print service hands jobs to the first worker that is free', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('gives each worker two jobs and keeps the rest in the order they were asked for', async () => {
    const prints = await load();
    for (const n of ['a', 'b', 'c', 'd', 'e', 'f']) void prints.prepare(job(n));
    const [w0, w1] = FakeWorker.all;
    expect(FakeWorker.all.length).toBe(2);
    expect(w0!.sent.map((s) => s.job.name)).toEqual(['a', 'c']);
    expect(w1!.sent.map((s) => s.job.name)).toEqual(['b', 'd']);
    w1!.answer(w1!.sent[0]!.id);
    expect(w1!.sent.map((s) => s.job.name)).toEqual(['b', 'd', 'e']); // the worker that finished takes the next in line
    w0!.answer(w0!.sent[0]!.id);
    expect(w0!.sent.map((s) => s.job.name)).toEqual(['a', 'c', 'f']);
  });

  it('does not queue a job behind a long one while another worker is free', async () => {
    const prints = await load();
    for (const n of ['long', 'x', 'y', 'z']) void prints.prepare(job(n));
    const [w0, w1] = FakeWorker.all;
    // w0 holds 'long' and 'y'; w1 holds 'x' and 'z'; both answered quickly on w1
    w1!.answer(w1!.sent[0]!.id); w1!.answer(w1!.sent[1]!.id);
    void prints.prepare(job('late'));
    expect(w1!.sent.map((s) => s.job.name)).toContain('late');
    expect(w0!.sent.map((s) => s.job.name)).not.toContain('late');
  });

  it('gives nothing to wait behind a job that takes seconds', async () => {
    const prints = await load();
    void prints.prepare({ kind: 'hero', slug: 'h' } as unknown as Parameters<typeof prints.prepare>[0]);
    for (const n of ['a', 'b', 'c']) void prints.prepare(job(n));
    const [w0, w1] = FakeWorker.all;
    expect(w0!.sent.map((s) => s.job.kind)).toEqual(['hero']);
    expect(w1!.sent.map((s) => s.job.name)).toEqual(['a', 'b']);
    w0!.answer(w0!.sent[0]!.id);
    expect(w0!.sent.map((s) => s.job.name)).toContain('c');
  });

  it('answers with no record when its pictures cannot be put on canvases, and lets the pictures go', async () => {
    const prints = await load();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    const close = vi.fn(), asked = prints.prepare(job('full'));
    const w = FakeWorker.all[0]!;
    w.onmessage!({ data: { id: w.sent[0]!.id, records: [{ sig: 's', image: { width: 1, height: 1, close }, glow: null }], ms: 1 } });
    await expect(asked).resolves.toBeUndefined();
    expect(close).toHaveBeenCalled();
  });

  it('gives up on a hero only after its worker has had it for the limit with the page visible', async () => {
    const prints = await load();
    const { PRINT_LIMIT_MS } = await import('./service.ts');
    const page = { visibilityState: 'visible' };
    vi.stubGlobal('document', page);
    const hero = (slug: string) => ({ kind: 'hero', slug }) as unknown as Parameters<typeof prints.prepare>[0];
    const settled: string[] = [];
    for (const n of ['a', 'b', 'c']) void prints.prepare(hero(n)).then(() => settled.push(n)); // two workers: c waits in the queue
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS / 2);
    page.visibilityState = 'hidden'; // the phone is locked
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS * 2);
    expect(settled).toEqual([]);
    page.visibilityState = 'visible';
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS / 2);
    expect(settled).toEqual(['a', 'b']); // c has not been taken by a worker, so its time has not started
    // the workers that never answered are ended, and c is given to a new one
    expect(FakeWorker.all.slice(2).flatMap((w) => w.sent.map((m) => (m.job as unknown as { slug: string }).slug))).toEqual(['c']);
  });

  it('replaces workers hung on short jobs, so that what waits behind them is still printed', async () => {
    const prints = await load();
    const { PRINT_LIMIT_MS } = await import('./service.ts');
    for (const n of ['a', 'b', 'c', 'd']) void prints.prepare(job(n)); // two workers, two each
    void prints.prepare({ kind: 'hero', slug: 'e' } as unknown as Parameters<typeof prints.prepare>[0]);
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS);
    expect(FakeWorker.all.slice(2).flatMap((w) => w.sent.map((m) => (m.job as unknown as { slug?: string }).slug))).toContain('e');
  });

  it('counts a job\'s time from when its worker starts it, not from behind the job ahead', async () => {
    const prints = await load();
    const { PRINT_LIMIT_MS } = await import('./service.ts');
    const settled: string[] = [];
    for (const n of ['a', 'b', 'c']) void prints.prepare(job(n)).then(() => settled.push(n)); // a and c go to one worker
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS * 0.75);
    const w = FakeWorker.all[0]!;
    w.answer(w.sent[0]!.id);
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS * 0.75); // c is older than the limit, but not at work that long
    expect(settled).not.toContain('c');
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS / 2);
    expect(settled).toContain('c');
  });

  it('puts the player\'s own figure ahead of every job that waits, the long ones too', async () => {
    const prints = await load();
    const of = (j: object) => void prints.prepare(j as unknown as Parameters<typeof prints.prepare>[0]);
    for (const slug of ['a', 'b', 'c', 'd']) of({ kind: 'hero', slug });
    of({ kind: 'puppet', puppet: 'hero' });
    const [w0] = FakeWorker.all;
    w0!.answer(w0!.sent[0]!.id);
    expect(w0!.sent.map((s) => s.job.kind)).toEqual(['hero', 'puppet', 'hero']); // the figure is short, so the next long one waits behind it
  });

  it('prints the walls and roofs the tiles wait for ahead of the long jobs that wait', async () => {
    const prints = await load();
    const of = (j: object) => void prints.prepare(j as unknown as Parameters<typeof prints.prepare>[0]);
    for (const slug of ['a', 'b']) of({ kind: 'hero', slug });
    of({ kind: 'terminals' });
    of({ kind: 'facades', style: 0 });
    of({ kind: 'roofs', roof: 0 });
    const [w0] = FakeWorker.all;
    w0!.answer(w0!.sent[0]!.id);
    expect(w0!.sent.map((s) => s.job.kind)).toEqual(['hero', 'facades', 'roofs']);
  });

  it('asks a build that is still in flight once', async () => {
    const prints = await load();
    const a = prints.prepare(job('same')), b = prints.prepare(job('same'));
    expect(a).toBe(b);
    expect(FakeWorker.all.flatMap((w) => w.sent).length).toBe(1);
  });

  it('counts the time the workers spent by kind of job', async () => {
    const prints = await load();
    const p = prints.prepare(job('dog'));
    const w = FakeWorker.all[0]!;
    w.answer(w.sent[0]!.id);
    await vi.runAllTimersAsync();
    await p;
    expect(prints.totals.byKind.creature).toMatchObject({ n: 1, ms: 1 });
  });
});

describe('the order of the queue', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('puts a long job (a hero, the terminals) ahead of the short ones that wait, and keeps the rest in order', async () => {
    const prints = await load();
    const kind = (kind: string, name: string) => ({ kind, name }) as unknown as Parameters<Awaited<ReturnType<typeof load>>['prepare']>[0];
    for (const n of ['a', 'b', 'c', 'd']) void prints.prepare(kind('creature', n)); // two workers hold two each
    void prints.prepare(kind('creature', 'e')); void prints.prepare(kind('creature', 'f'));
    void prints.prepare(kind('hero', 'big'));
    const [w0] = FakeWorker.all;
    w0!.answer(w0!.sent[0]!.id);
    expect(w0!.sent.map((s) => s.job.name)).toEqual(['a', 'c', 'big']); // ahead of e and f, which were asked for first
  });
});

describe('a job shared between the workers', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  type Sent = { id: number; job: { kind: string; name?: string }; share?: { part: number; of: number } };
  const hero = { kind: 'hero', slug: 'h' } as unknown as Parameters<Awaited<ReturnType<typeof load>>['prepare']>[0];
  /** The service with this many workers. */
  const withWorkers = async (n: number, userAgent = '') => {
    const prints = await load();
    vi.stubGlobal('navigator', { hardwareConcurrency: n + 1, userAgent });
    (await import('../../boot/width.ts')).behindTheScreen.on = true;
    return prints;
  };
  const sent = () => FakeWorker.all.flatMap((w) => (w.sent as Sent[]).map((m) => ({ w, ...m })));
  const shares = () => sent().filter((m) => m.share);
  /** Answers a share with its records: sheet n is record n. */
  const answer = (m: ReturnType<typeof sent>[number], sheets = 5, close = vi.fn()) => {
    const records = Array.from({ length: sheets }, (_, at) => ({ sig: `s${at}`, at, sheet: at, glow: null, image: { width: 1, height: 1, close } })).filter((r) => r.at % m.share!.of === m.share!.part);
    m.w.onmessage!({ data: { id: m.id, records, ms: 1 } });
    return close;
  };
  const canvases = () => vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: () => {} }) }) });

  it('leaves one worker free, and gives the records back in the order of the build', async () => {
    const prints = await withWorkers(3);
    canvases();
    const asked = prints.prepare(hero, false, true);
    expect(prints.prepare(hero)).toBe(asked);
    expect(shares().map((m) => m.share)).toEqual([{ part: 0, of: 2 }, { part: 1, of: 2 }]);
    void prints.prepare(job('figure'));
    expect(FakeWorker.all.map((w) => w.sent.map((m) => m.job.kind))).toEqual([['hero'], ['hero'], ['creature']]);
    for (const m of shares().reverse()) answer(m);
    expect((await asked)!.map((r) => r.sig)).toEqual(['s0', 's1', 's2', 's3', 's4']);
  });

  it('leaves that worker free of a second shared job too', async () => {
    const prints = await withWorkers(3);
    void prints.prepare(hero, false, true);
    void prints.prepare({ ...hero, slug: 'other' } as typeof hero, false, true);
    void prints.prepare(job('wall'));
    expect(FakeWorker.all.map((w) => w.sent.length)).toEqual([1, 1, 1]);
    expect(FakeWorker.all[2]!.sent[0]!.job.name).toBe('wall');
    answer(shares()[0]!);
    expect(shares()).toHaveLength(3);
  });

  it.each([1, 2])('is drawn whole, once, with %i worker(s)', async (n) => {
    const prints = await withWorkers(n);
    void prints.prepare(hero, false, true);
    // a pool has two workers at the least, unless one could not start
    expect(sent().map((m) => [m.job.kind, m.share])).toEqual([['hero', undefined]]);
  });

  it.each([
    ['Safari on an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', false],
    ['Chrome on an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.33 Mobile/15E148 Safari/604.1', false],
    ['Chrome on an iPad that asks for desktop pages', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138 Version/11.1.1 Safari/605.1.15', false],
    ['Safari on a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', false],
    ['Firefox on Android', 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0', true],
    ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36', true],
  ])('is shared outside WebKit alone: %s', async (_, userAgent, split) => {
    const prints = await withWorkers(3, userAgent);
    void prints.prepare(hero, false, true);
    expect(sent().map((m) => m.share)).toEqual(split ? [{ part: 0, of: 2 }, { part: 1, of: 2 }] : [undefined]);
  });

  it('asks for a share that failed one more time, and says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const prints = await withWorkers(3);
    canvases();
    const asked = prints.prepare(hero, false, true);
    const [a, b] = shares();
    a!.w.onmessage!({ data: { id: a!.id, ms: 1, error: 'stopped half way' } });
    answer(b!);
    await vi.advanceTimersByTimeAsync(0);
    expect(shares()).toHaveLength(3);
    answer(shares().find((m) => m.id !== a!.id && m.share!.part === 0)!);
    expect((await asked)!.map((r) => r.sig)).toEqual(['s0', 's1', 's2', 's3', 's4']);
    expect(warn).toHaveBeenCalledWith('prints: stopped half way');
  });

  it('gives the share of a worker that hangs to a new one', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const prints = await withWorkers(3), { PRINT_LIMIT_MS } = await import('./service.ts');
    canvases();
    const asked = prints.prepare(hero, false, true);
    answer(shares()[1]!);
    await vi.advanceTimersByTimeAsync(PRINT_LIMIT_MS);
    expect(FakeWorker.all).toHaveLength(4);
    answer(shares().at(-1)!);
    expect((await asked)!).toHaveLength(5);
  });

  it('fails as a whole when a share fails twice, and lets the other pictures go', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const prints = await withWorkers(3);
    canvases();
    const asked = prints.prepare(hero, false, true), close = answer(shares()[1]!);
    for (let i = 0; i < 2; i++) { const m = shares().filter((x) => x.share!.part === 0).at(-1)!; m.w.onmessage!({ data: { id: m.id, ms: 1, error: 'no' } }); await vi.advanceTimersByTimeAsync(0); }
    await expect(asked).resolves.toBeUndefined();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('answers when the workers cannot run at all', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const prints = await withWorkers(3), asked = prints.prepare(hero, false, true);
    FakeWorker.all[0]!.onerror!();
    await expect(asked).resolves.toBeUndefined();
  });
});
