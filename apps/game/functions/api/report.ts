/**
 * Cloudflare Pages Function: POST /api/report
 *
 * A short error report from a page of the game (`apps/game/src/boot/errors.ts`): the message, the stack, the build id,
 * the mode and the tile. Nothing else is kept: the known fields are copied out and written as one log line, which the
 * owner reads with `wrangler pages deployment tail`. No position history and no personal data reach this function.
 */

/** The largest body taken, bytes. The page cuts its stack at 4 kB, so a real report is well under this. */
export const MAX_BODY_BYTES = 8192;

type Log = (line: string) => void;
const FIELDS = { kind: 40, message: 500, stack: 4096, build: 80, mode: 20, tile: 16 } as const;
type Field = keyof typeof FIELDS;
export type ReportBody = Record<Field, string | null>;

const answer = (status: number, text = '') => new Response(text || null, { status, headers: { 'Cache-Control': 'no-store', ...(text ? { 'Content-Type': 'text/plain; charset=utf-8' } : {}) } });

/** The report's fields, or undefined when the body is not a report (every field a string, `tile` may be null). */
export function readReport(json: unknown): ReportBody | undefined {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined;
  const o = json as Record<string, unknown>;
  const out = {} as ReportBody;
  for (const [k, max] of Object.entries(FIELDS) as [Field, number][]) {
    const v = o[k];
    if (v === null && k === 'tile') { out[k] = null; continue; }
    if (v === undefined && k !== 'message') { out[k] = k === 'tile' ? null : ''; continue; }
    if (typeof v !== 'string') return undefined;
    out[k] = v.slice(0, max);
  }
  return out;
}

/** The handler with the log passed in, so tests need no Workers runtime. */
export async function handleReport(request: Request, log: Log): Promise<Response> {
  if (request.method !== 'POST') return answer(405);
  const type = (request.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'application/json') return answer(415, 'application/json only');
  const claimed = Number(request.headers.get('Content-Length') ?? '0');
  if (claimed > MAX_BODY_BYTES) return answer(413);
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY_BYTES) return answer(413);
  let json: unknown;
  try { json = JSON.parse(new TextDecoder().decode(buf)); } catch { return answer(400, 'not JSON'); }
  const report = readReport(json);
  if (!report) return answer(400, 'not a report');
  log(JSON.stringify({ report }));
  return answer(204);
}

export const onRequest = (ctx: { request: Request }): Promise<Response> => handleReport(ctx.request, (line) => console.log(line));
