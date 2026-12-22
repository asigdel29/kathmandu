import { describe, expect, it } from 'vitest';
import { buildReport, describeError, ErrorLog, ERROR_LOG_SIZE, REPORT_EVERY_MS, Reporter, STACK_MAX_BYTES } from './errors.ts';

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe('buildReport', () => {
  it('carries the message, the stack, the build id, the mode and the tile, and nothing else', () => {
    const r = buildReport({ kind: 'error', message: 'boom', stack: 'Error: boom\n    at f (main.ts:1:2)' }, { build: 'abc123', mode: 'drive', tile: 'x14_y17' });
    expect(r).toEqual({ kind: 'error', message: 'boom', stack: 'Error: boom\n    at f (main.ts:1:2)', build: 'abc123', mode: 'drive', tile: 'x14_y17' });
  });

  it('cuts the stack at 4 kB (UTF-8 bytes) and the message at 500 characters', () => {
    const r = buildReport({ kind: 'error', message: 'm'.repeat(2000), stack: `${'a'.repeat(3000)}${'न'.repeat(1000)}` }, { build: 'b', mode: 'walk', tile: null });
    expect(STACK_MAX_BYTES).toBe(4096);
    expect(bytes(r.stack)).toBeLessThanOrEqual(4096);
    expect(bytes(r.stack)).toBeGreaterThan(4090);
    expect(r.stack.startsWith('a'.repeat(3000))).toBe(true);
    expect(r.stack.endsWith('\uFFFD')).toBe(false); // never half a character
    expect(r.message.length).toBe(500);
  });

  it('fills a missing build id, stack and tile with empty values', () => {
    const r = buildReport({ kind: 'rejection', message: 'x' }, { mode: 'explore' });
    expect(r).toEqual({ kind: 'rejection', message: 'x', stack: '', build: '', mode: 'explore', tile: null });
  });
});

describe('describeError', () => {
  it('reads an Error, a string and anything else', () => {
    const e = new Error('bad'); e.stack = 'Error: bad\n at x';
    expect(describeError(e)).toEqual({ message: 'bad', stack: 'Error: bad\n at x' });
    expect(describeError('plain')).toEqual({ message: 'plain', stack: '' });
    expect(describeError({ code: 3 })).toEqual({ message: '[object Object]', stack: '' });
    expect(describeError(undefined)).toEqual({ message: 'undefined', stack: '' });
  });
});

describe('ErrorLog', () => {
  it('keeps the last 20, oldest first', () => {
    const log = new ErrorLog();
    expect(ERROR_LOG_SIZE).toBe(20);
    for (let i = 0; i < 25; i++) log.push({ kind: 'error', message: `e${i}`, at: i });
    const list = log.list();
    expect(list).toHaveLength(20);
    expect(list[0]!.message).toBe('e5');
    expect(list.at(-1)!.message).toBe('e24');
    expect(log.total).toBe(25);
  });
});

describe('Reporter', () => {
  it('sends the first report, not a second one within 60 s, and the next one after', () => {
    const sent: string[] = [];
    let now = 1000;
    const rep = new Reporter((body) => { sent.push(body); }, () => now);
    const r = buildReport({ kind: 'error', message: 'one' }, { build: 'b', mode: 'walk', tile: 'x14_y17' });
    expect(rep.send(r)).toBe(true);
    now += 30_000;
    expect(rep.send({ ...r, message: 'two' })).toBe(false);
    now += REPORT_EVERY_MS - 30_000;
    expect(rep.send({ ...r, message: 'three' })).toBe(true);
    expect(sent.map((b) => JSON.parse(b).message)).toEqual(['one', 'three']);
    expect(rep.sent).toBe(2);
    expect(rep.dropped).toBe(1);
  });

  it('does nothing when the send fails, at once or later', async () => {
    let now = 0;
    const throws = new Reporter(() => { throw new Error('offline'); }, () => now);
    expect(() => throws.send(buildReport({ kind: 'error', message: 'x' }, { mode: 'walk' }))).not.toThrow();
    const rejects = new Reporter(() => Promise.reject(new Error('offline')), () => now);
    expect(() => rejects.send(buildReport({ kind: 'error', message: 'x' }, { mode: 'walk' }))).not.toThrow();
    await new Promise((r) => setTimeout(r, 0)); // an unhandled rejection would fail the run here
    now += 1;
  });
});
