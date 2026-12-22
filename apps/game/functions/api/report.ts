/**
 * Cloudflare Pages Function: POST /api/report
 *
 * A small error report from the game (src/boot/errors.ts): the kind, the message, the stack, the build, the mode, the
 * tile and the part that failed. The function checks the body and writes one line to the function's log. It keeps
 * only the known fields, so nothing else a client sends is stored. It answers 204, or 400, 413 or 415.
 */

export const MAX_BODY_BYTES = 8 * 1024;
const KINDS = new Set(['error', 'rejection', 'late']);
const FIELDS = { message: 500, stack: 4096, build: 64, mode: 32, tile: 16, part: 64 } as const;
const REQUIRED = ['message', 'stack', 'build', 'mode', 'tile'] as const;

interface Ctx { request: Request }
export interface ReportDeps { log(line: string): void }

const status = (code: number): Response => new Response(null, { status: code, headers: { 'Cache-Control': 'no-store' } });

export async function handleReport(ctx: Ctx, deps: ReportDeps): Promise<Response> {
  const req = ctx.request;
  const type = (req.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'application/json') return status(415);
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES) return status(413);
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return status(413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return status(400); }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return status(400);
  const b = body as Record<string, unknown>;
  if (typeof b.kind !== 'string' || !KINDS.has(b.kind)) return status(400);
  const report: Record<string, string> = { kind: b.kind };
  for (const [k, max] of Object.entries(FIELDS)) {
    const v = b[k];
    if (v === undefined && !(REQUIRED as readonly string[]).includes(k)) continue;
    if (typeof v !== 'string' || v.length > max) return status(400);
    report[k] = v;
  }
  deps.log(JSON.stringify({ report }));
  return status(204);
}

export const onRequestPost = (ctx: Ctx, deps: ReportDeps = { log: (line) => { console.log(line); } }): Promise<Response> => handleReport(ctx, deps);
