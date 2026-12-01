/**
 * Names for printed signage. The public map data gives `name` (any script), `name:en` and `name:ne`; a board prints the
 * Latin and the Devanagari name when both exist, one line each. Pure functions, shared by the shop, stop, place and
 * road paths of the pipeline.
 */

const DEVANAGARI = /[\u0900-\u097F]/g;
const LATIN = /[A-Za-z\u00C0-\u024F]/g;
/** Longest name a board prints (characters); longer ones are map notes, not signs. */
export const MAX_NAME_CHARS = 56;

export function hasDevanagari(s: string): boolean { return /[\u0900-\u097F]/.test(s); }
export function hasLatin(s: string): boolean { return /[A-Za-z]/.test(s); }

/** NFC, control characters out, whitespace collapsed; undefined when nothing printable is left. */
export function cleanName(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const s = raw.normalize('NFC').replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\u2028\u2029\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > MAX_NAME_CHARS) return undefined;
  // a name must carry letters; "123", "-" and the like are not signs
  if (!/[\p{L}]/u.test(s)) return undefined;
  return s;
}

export interface Names { name?: string; nameNe?: string }

/**
 * `name:ne` is the Devanagari name; otherwise a `name` written mostly in Devanagari is. `name:en` is the Latin name;
 * otherwise a `name` written mostly in Latin letters is. A name in both scripts goes to the script it mostly uses.
 */
export function namesOf(tags: Record<string, string | boolean | undefined>): Names {
  const str = (k: string): string | undefined => { const v = tags[k]; return typeof v === 'string' ? v : undefined; };
  const name = cleanName(str('name'));
  let latin = cleanName(str('name:en'));
  let dev = cleanName(str('name:ne'));
  if (dev && !hasDevanagari(dev)) dev = undefined;
  if (latin && !hasLatin(latin)) latin = undefined;
  if (name) {
    const d = (name.match(DEVANAGARI) ?? []).length, l = (name.match(LATIN) ?? []).length;
    if (d > l) dev ??= name; else if (l > 0) latin ??= name;
  }
  const out: Names = {};
  if (latin) out.name = latin;
  if (dev) out.nameNe = dev;
  return out;
}
