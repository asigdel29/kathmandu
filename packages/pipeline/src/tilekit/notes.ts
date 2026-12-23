// Parsers for a tile's notes file (world/tiles/<id>/tile.md): heading, sections, coordinates, cited ids, count claims, sentences and banned words.
import { createHash } from 'node:crypto';
import type { XZ } from './geometry.ts';

/** The parts of a tile.md that the mechanical check reads. */
export interface TileNotes {
  /** The first line, as written. */
  heading: string;
  /** True when the heading is `# <id> - <name>` with a hyphen or a dash. */
  headingOk: boolean;
  /** The name after the dash, when the heading is well formed. */
  name?: string;
  /** The bullets between the heading and the first section, without the bullet mark. */
  facts: string[];
  /** True when the `## POIs` section exists. */
  hasPois: boolean;
  /** True when the `## Mission hooks` section exists. */
  hasHooks: boolean;
  /** The non-empty lines of `## POIs`, without the bullet mark. */
  pois: string[];
  /** The non-empty lines of `## Mission hooks`, without the bullet mark. */
  hooks: string[];
}

const BULLET = /^\s*[-*]\s+/;

/** The non-empty lines of a block, each without its bullet mark. */
function entries(lines: readonly string[]): string[] {
  return lines.filter((l) => l.trim()).map((l) => l.replace(BULLET, '').trim());
}

/** Split a tile.md into the parts the check reads. `id` is the tile the file must name. */
export function parseTileNotes(md: string, id: string): TileNotes {
  const lines = md.split('\n');
  const heading = lines[0] ?? '';
  const match = new RegExp(`^# ${id} (?:-|—|–) (\\S.*)$`).exec(heading.trimEnd());
  const sectionAt = (title: string): number => lines.findIndex((l) => new RegExp(`^## ${title}\\s*$`).test(l));
  const poisAt = sectionAt('POIs');
  const hooksAt = sectionAt('Mission hooks');
  const firstSection = lines.findIndex((l, k) => k > 0 && /^## /.test(l));
  const endOf = (start: number): number => {
    const next = lines.findIndex((l, k) => k > start && /^## /.test(l));
    return next < 0 ? lines.length : next;
  };
  const head = lines.slice(1, firstSection < 0 ? lines.length : firstSection);
  return {
    heading,
    headingOk: match !== null,
    name: match?.[1]?.trim(),
    facts: entries(head.filter((l) => BULLET.test(l))),
    hasPois: poisAt >= 0,
    hasHooks: hooksAt >= 0,
    pois: poisAt < 0 ? [] : entries(lines.slice(poisAt + 1, endOf(poisAt))),
    hooks: hooksAt < 0 ? [] : entries(lines.slice(hooksAt + 1, endOf(hooksAt))),
  };
}

const NUMBER = '(-?\\d+(?:\\.\\d+)?)';
const COORDINATE_PAIR = new RegExp(`\\(\\s*(?:x\\s*[=:]?\\s*)?${NUMBER}\\s*,\\s*(?:z\\s*[=:]?\\s*)?${NUMBER}\\s*\\)`, 'gi');

/** Every tile-local coordinate pair in a line: `(590, 44)`, `(x 590, z 44)`, `(x=590, z=44)`. */
export function hookCoordinates(line: string): XZ[] {
  return [...line.matchAll(COORDINATE_PAIR)].map((m): XZ => [Number(m[1]), Number(m[2])]);
}

/** Every feature id in a text (`n`, `w`, `r` or `a` and five digits or more), in order, once each. */
export function citedIds(text: string): string[] {
  return [...new Set([...text.matchAll(/\b[nwra]\d{5,}\b/g)].map((m) => m[0]))];
}

/** The kinds of thing that a count in a tile.md can be checked against the features. */
export type CountKind = 'building' | 'school' | 'college' | 'kindergarten' | 'hospital' | 'clinic' | 'temple' | 'worship' | 'bank' | 'greenhouse';

/** One "<n> <noun>" statement of a tile.md. */
export interface CountClaim {
  /** The words as written, for the report. */
  phrase: string;
  count: number;
  kind: CountKind;
  /** `about`: near the count; `min`: the count or more; `max`: the count or fewer; `exact` otherwise. */
  bound: 'exact' | 'about' | 'min' | 'max';
  /** True when words stand between the number and the noun ("5 named schools"): the claim can be about a part. */
  qualified: boolean;
}

/** The nouns the count check knows, longest first so that "places of worship" wins over a shorter noun. */
const COUNT_NOUNS: readonly (readonly [RegExp, CountKind])[] = [
  [/^places of worship$/, 'worship'], [/^(?:buildings|footprints)$/, 'building'], [/^schools$/, 'school'], [/^colleges$/, 'college'],
  [/^kindergartens$/, 'kindergarten'], [/^hospitals$/, 'hospital'], [/^(?:clinics|health posts)$/, 'clinic'], [/^temples$/, 'temple'],
  [/^banks$/, 'bank'], [/^greenhouses$/, 'greenhouse'],
];
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const BOUND_WORDS: readonly (readonly [RegExp, CountClaim['bound']])[] = [
  [/^(?:about|around|roughly|nearly|almost|some|approximately)$/, 'about'],
  [/^(?:over|more than|at least)$/, 'min'],
  [/^(?:under|fewer than|less than|up to|at most)$/, 'max'],
];
const COUNT_CLAIM = new RegExp(
  `(?:\\b(about|around|roughly|nearly|almost|some|approximately|over|more than|at least|under|fewer than|less than|up to|at most)\\s+)?`
  + `\\b(\\d{1,3}(?:,\\d{3})+|\\d+|${NUMBER_WORDS.join('|')})\\s+((?:[a-z-]+\\s+){0,2}?)`
  + `(places of worship|buildings|footprints|schools|colleges|kindergartens|hospitals|clinics|health posts|temples|banks|greenhouses)\\b`, 'gi');

/** Every count statement about a kind of feature that the snapshot carries. A singular noun ("1 school") is not read. */
export function countClaims(text: string): CountClaim[] {
  const out: CountClaim[] = [];
  for (const m of text.matchAll(COUNT_CLAIM)) {
    const raw = m[2]!.toLowerCase();
    const word = NUMBER_WORDS.indexOf(raw);
    const count = word >= 0 ? word : Number(raw.replace(/,/g, ''));
    const kind = COUNT_NOUNS.find(([re]) => re.test(m[4]!.toLowerCase()))?.[1];
    if (!kind || !Number.isFinite(count)) continue;
    const bound = BOUND_WORDS.find(([re]) => re.test((m[1] ?? '').toLowerCase()))?.[1] ?? 'exact';
    out.push({ phrase: m[0].trim(), count, kind, bound, qualified: m[3]!.trim() !== '' });
  }
  return out;
}

/**
 * Every sentence of the prose with more than `maxWords` words. Headings are not prose; a bullet mark is not a word.
 * In the POIs section a line is `<id> - <name> - <one line>`, so each part between spaced dashes is counted alone.
 */
export function longSentences(md: string, maxWords: number): { words: number; text: string }[] {
  const out: { words: number; text: string }[] = [];
  let inPois = false;
  for (const line of md.split('\n')) {
    if (line.startsWith('#')) inPois = /^## POIs\s*$/.test(line);
    if (line.startsWith('#') || !line.trim()) continue;
    const parts = inPois ? line.replace(BULLET, '').split(/\s+[-—–]\s+/) : [line.replace(BULLET, '')];
    for (const sentence of parts.flatMap((part) => part.split(/(?<=[.!?।])\s+/))) {
      const words = sentence.split(/\s+/).filter(Boolean).length;
      if (words > maxWords) out.push({ words, text: sentence.trim() });
    }
  }
  return out;
}

/** Words that a tile file must not contain (CONTINUE.md section 4, rule 3), matched as whole words in any case. */
const BANNED = /\b(?:AI|assistants?|agents?|bots?|generated|Co-Authored-By)\b/gi;
/**
 * Uses of two banned words that name a thing in the valley: a trade ("travel agents") and a tree (Nepali "bot", as in
 * "pipal bot"). The word before decides.
 */
const ALLOWED_BEFORE: Record<string, RegExp> = {
  agent: /\b(?:travel|ticket|booking|estate|cargo|shipping|clearing|customs|insurance|news|remittance|manpower)\s+$/i,
  bot: /\b(?:pipal|peepal|pipple|bar|simal|sami|swami|kapur|chautari)\s+$/i,
};
/**
 * Product names that a tile file must not contain, as the first 12 hex digits of the SHA-256 of the lower-case name.
 * The names are stored as digests so that this file passes the rule it applies.
 */
const BANNED_NAME_DIGESTS: ReadonlySet<string> = new Set([
  'c857d09db23e', 'c70eca6b0f88', '7d3194f79e64', '60965168ce76', '053ea4804ef1', '3ea125d0bff3',
  '487b91042c7c', 'de2187af3fb0', '57de4cf40144', '5792d2981981', '46a4eebd20d8', '5d0c0ab127fd',
]);

/** Every banned word or product name in a text, as written, in order, once each. */
export function bannedWords(text: string): string[] {
  const hits: { at: number; word: string }[] = [];
  for (const m of text.matchAll(BANNED)) {
    const allowed = ALLOWED_BEFORE[m[0].toLowerCase().replace(/s$/, '')];
    if (!allowed?.test(text.slice(Math.max(0, m.index - 24), m.index))) hits.push({ at: m.index, word: m[0] });
  }
  for (const m of text.matchAll(/[A-Za-z]+/g)) {
    const digest = createHash('sha256').update(m[0].toLowerCase()).digest('hex').slice(0, 12);
    if (BANNED_NAME_DIGESTS.has(digest)) hits.push({ at: m.index, word: m[0] });
  }
  return [...new Set(hits.sort((a, b) => a.at - b.at).map((h) => h.word))];
}
