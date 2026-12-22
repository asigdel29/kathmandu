import { describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES, onRequestPost } from './report.ts';

const good = { kind: 'error', message: 'boom', stack: 'Error: boom\n  at x', build: 'b1', mode: 'walk', tile: 'x14_y17' };
const post = (body: string, type = 'application/json') => new Request('https://x.test/api/report', { method: 'POST', headers: { 'Content-Type': type }, body });

describe('POST /api/report', () => {
  it('takes a report and answers 204', async () => {
    const logged: string[] = [];
    const res = await onRequestPost({ request: post(JSON.stringify(good)) }, { log: (s) => { logged.push(s); } });
    expect(res.status).toBe(204);
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0]!)).toMatchObject({ report: { message: 'boom', tile: 'x14_y17' } });
  });
  it(`rejects a body over ${MAX_BODY_BYTES / 1024} kB`, async () => {
    const big = JSON.stringify({ ...good, stack: 'x'.repeat(MAX_BODY_BYTES) });
    const res = await onRequestPost({ request: post(big) }, { log: () => {} });
    expect(res.status).toBe(413);
  });
  it('rejects a wrong content type', async () => {
    const res = await onRequestPost({ request: post(JSON.stringify(good), 'text/plain') }, { log: () => {} });
    expect(res.status).toBe(415);
  });
  it('rejects a body that is not a report', async () => {
    for (const body of ['not json', '[]', JSON.stringify({ ...good, message: 3 }), JSON.stringify({ ...good, kind: 'other' })]) {
      const res = await onRequestPost({ request: post(body) }, { log: () => {} });
      expect(res.status, body).toBe(400);
    }
  });
  it('keeps only the known fields', async () => {
    const logged: string[] = [];
    await onRequestPost({ request: post(JSON.stringify({ ...good, x: 12.5, z: 3, ua: 'secret' })) }, { log: (s) => { logged.push(s); } });
    expect(Object.keys((JSON.parse(logged[0]!) as { report: object }).report).sort()).toEqual(['build', 'kind', 'message', 'mode', 'stack', 'tile']);
  });
});
