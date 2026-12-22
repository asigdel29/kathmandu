import { describe, expect, it } from 'vitest';
import { entryOf, ERROR_LIMIT, type ErrorEntry, type ErrorEventLike, ErrorLog, installErrorCapture, type ReportContext } from './errors.ts';
import { buildReport, MESSAGE_LIMIT, REPORT_EVERY_MS, Reporter, STACK_LIMIT } from './reporter.ts';

const ctx = { build: 'b123', mode: 'walk', tile: 'x14_y17' };

describe('entryOf', () => {
  it('reads an Error, a string and anything else', () => {
    const e = new Error('boom');
    expect(entryOf('error', e, 5)).toMatchObject({ kind: 'error', message: 'boom', at: 5 });
    expect(entryOf('error', e, 5).stack).toContain('boom');
    expect(entryOf('rejection', 'plain', 1)).toMatchObject({ message: 'plain', stack: '' });
    expect(entryOf('rejection', { code: 7 }, 1).message).toBe('[object Object]');
    expect(entryOf('late', undefined, 1, 'air')).toMatchObject({ message: 'undefined', part: 'air' });
  });
});

describe('ErrorLog', () => {
  it(`keeps the last ${ERROR_LIMIT} entries in order and counts every one`, () => {
    const log = new ErrorLog();
    for (let i = 0; i < ERROR_LIMIT + 5; i++) log.push(entryOf('error', `e${i}`, i));
    const list = log.list();
    expect(list).toHaveLength(ERROR_LIMIT);
    expect(list[0]!.message).toBe('e5');
    expect(list.at(-1)!.message).toBe(`e${ERROR_LIMIT + 4}`);
    expect(log.total).toBe(ERROR_LIMIT + 5);
  });
  it('tells a listener about each new entry', () => {
    const log = new ErrorLog();
    let seen = 0;
    log.onChange = () => { seen++; };
    log.push(entryOf('error', 'a', 0)); log.push(entryOf('error', 'b', 0));
    expect(seen).toBe(2);
  });
});

describe('buildReport', () => {
  it('has the message, the stack, the build, the mode and the tile, and nothing else', () => {
    const r = buildReport(entryOf('error', new Error('x'), 10, 'air'), ctx);
    expect(Object.keys(r).sort()).toEqual(['build', 'kind', 'message', 'mode', 'part', 'stack', 'tile']);
    expect(r).toMatchObject({ kind: 'error', message: 'x', build: 'b123', mode: 'walk', tile: 'x14_y17', part: 'air' });
    expect(Object.keys(buildReport(entryOf('error', 'y', 1), ctx))).not.toContain('part');
  });
  it(`cuts the stack at ${STACK_LIMIT} characters (4 kB) and the message at ${MESSAGE_LIMIT}`, () => {
    const e = entryOf('error', 'm'.repeat(2000), 0);
    e.stack = 's'.repeat(20_000);
    const r = buildReport(e, ctx);
    expect(r.stack).toHaveLength(4096);
    expect(r.message).toHaveLength(MESSAGE_LIMIT);
  });
});

describe('Reporter', () => {
  it(`sends one report, then none for ${REPORT_EVERY_MS / 1000} s`, () => {
    const sent: string[] = [];
    const rep = new Reporter((body) => { sent.push(body); });
    expect(rep.offer(entryOf('error', 'first', 0), ctx, 1000)).toBe(true);
    expect(rep.offer(entryOf('error', 'second', 0), ctx, 1000 + REPORT_EVERY_MS - 1)).toBe(false);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!)).toMatchObject({ message: 'first', tile: 'x14_y17' });
    expect(rep.offer(entryOf('error', 'third', 0), ctx, 1000 + REPORT_EVERY_MS)).toBe(true);
    expect(sent).toHaveLength(2);
  });
  it('does nothing when the send throws', () => {
    const rep = new Reporter(() => { throw new Error('offline'); });
    expect(() => rep.offer(entryOf('error', 'x', 0), ctx, 0)).not.toThrow();
  });
});

describe('installErrorCapture', () => {
  const fakeWindow = () => {
    const handlers = new Map<string, (e: ErrorEventLike) => void>();
    return { handlers, target: { addEventListener: (type: string, fn: (e: ErrorEventLike) => void) => { handlers.set(type, fn); } } };
  };
  it('captures window errors and unhandled rejections into the log and hands each to the report with the context', () => {
    const { handlers, target } = fakeWindow();
    const log = new ErrorLog();
    const offered: [ErrorEntry, ReportContext][] = [];
    const sink = installErrorCapture(target, { log, report: (e, c) => { offered.push([e, c]); }, context: () => ctx, now: () => 0 });
    handlers.get('error')!({ error: new Error('thrown'), message: 'Uncaught Error: thrown' });
    handlers.get('error')!({ error: null, message: 'Script error.' });
    handlers.get('unhandledrejection')!({ reason: new Error('rejected') });
    sink.capture('late', new Error('late part'), 'sky');
    expect(log.list().map((e) => [e.kind, e.message])).toEqual([['error', 'thrown'], ['error', 'Script error.'], ['rejection', 'rejected'], ['late', 'late part']]);
    expect(offered).toHaveLength(4);
    expect(offered[3]![1]).toEqual(ctx);
  });
  it('keeps capturing when the context or the report throws', () => {
    const { target } = fakeWindow();
    const log = new ErrorLog();
    const sink = installErrorCapture(target, { log, report: () => { throw new Error('no network'); }, context: () => { throw new Error('not ready'); }, now: () => 0 });
    expect(() => sink.capture('error', 'x')).not.toThrow();
    expect(log.total).toBe(1);
  });
});
