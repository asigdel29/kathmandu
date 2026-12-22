import { describe, expect, it } from 'vitest';
import { handleReport, MAX_BODY_BYTES } from './report.ts';

const good = { kind: 'error', message: 'boom', stack: 'Error: boom\n    at f', build: 'abc', mode: 'walk', tile: 'x14_y17' };
const post = (body: string, type = 'application/json', extra: Record<string, string> = {}) =>
  new Request('https://kathmandu.example/api/report', { method: 'POST', headers: { 'Content-Type': type, ...extra }, body });

describe('POST /api/report', () => {
  it('takes a small JSON report, logs one line and answers 204', async () => {
    const lines: string[] = [];
    const res = await handleReport(post(JSON.stringify(good)), (l) => lines.push(l));
    expect(res.status).toBe(204);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({ report: good });
  });

  it('accepts a charset on the content type', async () => {
    expect((await handleReport(post(JSON.stringify(good), 'application/json; charset=utf-8'), () => undefined)).status).toBe(204);
  });

  it('rejects a wrong content type with 415', async () => {
    const lines: string[] = [];
    expect((await handleReport(post(JSON.stringify(good), 'text/plain'), (l) => lines.push(l))).status).toBe(415);
    expect((await handleReport(post(JSON.stringify(good), 'application/x-www-form-urlencoded'), (l) => lines.push(l))).status).toBe(415);
    expect(lines).toEqual([]);
  });

  it('rejects a body over 8 kB with 413, by its length and by its bytes', async () => {
    expect(MAX_BODY_BYTES).toBe(8192);
    const lines: string[] = [];
    const big = JSON.stringify({ ...good, stack: 'x'.repeat(9000) });
    expect((await handleReport(post(big), (l) => lines.push(l))).status).toBe(413);
    // a body that claims to be small and is not
    expect((await handleReport(post(big, 'application/json', { 'Content-Length': '100' }), (l) => lines.push(l))).status).toBe(413);
    expect(lines).toEqual([]);
  });

  it('rejects a body that is not a report with 400, and other methods with 405', async () => {
    expect((await handleReport(post('not json'), () => undefined)).status).toBe(400);
    expect((await handleReport(post(JSON.stringify({ message: 1 })), () => undefined)).status).toBe(400);
    expect((await handleReport(new Request('https://kathmandu.example/api/report'), () => undefined)).status).toBe(405);
  });

  it('logs only the known fields, so a client cannot add others', async () => {
    const lines: string[] = [];
    await handleReport(post(JSON.stringify({ ...good, x: 1, position: [1, 2] })), (l) => lines.push(l));
    expect(Object.keys(JSON.parse(lines[0]!).report).sort()).toEqual(['build', 'kind', 'message', 'mode', 'stack', 'tile']);
  });
});
