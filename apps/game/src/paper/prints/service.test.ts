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
