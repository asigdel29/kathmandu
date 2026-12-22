/**
 * The spec's QA frames (docs/paper-spec.md, QA line; the table in docs/runbooks/look.md), at 1920x1080 on the fixed
 * clock. One entry per saved frame. Frames that share a page (one `page` query) are captured in one browser session.
 * Add a frame by adding a row: the profile picks measure.py's gates for it.
 */
export type Profile = 'storybook' | 'dusk' | 'night';

export interface FrameSpec {
  /** File name without extension: frames/<name>.png */
  name: string;
  /** capture.py `--page` for this frame, relative to the built app's index.html */
  page: string;
  /** capture.py shot: overview = restart(); step(3.2), midrise = step(0.8), key = ?diag=key, test = ?test */
  shot: string;
  profile: Profile;
  /** What the frame shows, for the report. */
  what: string;
  /** A shape check, not a look: its hard metrics are notes (the key-only frame has black shadows by construction). */
  diagnostic?: boolean;
  /** Its own limit for the comparison with main (tools/look/diff.ts DEFAULT_LIMIT otherwise). */
  diffLimit?: { mad: number; overPct: number };
}

export const SIZE = '1920x1080';

// The clock defaults to Kathmandu's real time and the weather to the live feed; a gate frame must move with neither,
// so the weather, the date (the sun) and the Tihar strings are pinned.
const PIN = 'weather=clear&date=2026-02-01&tihar=0';
const HANUMAN = `index.html?tile=x14_y17&x=-6169&z=-463&t=12:00&${PIN}`;
const THAMEL = `index.html?tile=x15_y18&x=-5731&z=-1801&t=20:30&${PIN}`;
const SWAYAMBHU = `index.html?tile=x12_y18&x=-7822&z=-1606&t=16:45&${PIN}`;

export const FRAMES: FrameSpec[] = [
  { name: 'test-card', page: `index.html?t=12:00&${PIN}`, shot: 'test', profile: 'storybook', what: 'the paper test card under the day light' },
  { name: 'hanuman-overview', page: HANUMAN, shot: 'overview', profile: 'storybook', what: 'Hanuman Dhoka (x14_y17), noon, settled' },
  { name: 'hanuman-midrise', page: HANUMAN, shot: 'midrise', profile: 'storybook', what: 'Hanuman Dhoka, mid-rise (0.8 s)' },
  { name: 'hanuman-key', page: HANUMAN, shot: 'key', profile: 'storybook', what: 'Hanuman Dhoka, key light alone (shadow shapes)', diagnostic: true },
  { name: 'thamel-night', page: THAMEL, shot: 'overview', profile: 'night', what: 'Thamel (x15_y18) at 20:30' },
  { name: 'swayambhu-dusk', page: SWAYAMBHU, shot: 'overview', profile: 'dusk', what: 'Swayambhu hill (x12_y18) at 16:45' },
];

/** Frames grouped by page, in order, so one browser session serves each group. */
export function groupByPage(frames: FrameSpec[]): { page: string; frames: FrameSpec[] }[] {
  const groups = new Map<string, FrameSpec[]>();
  for (const f of frames) groups.set(f.page, [...(groups.get(f.page) ?? []), f]);
  return [...groups].map(([page, fs]) => ({ page, frames: fs }));
}

/** The `--page` value with a test flag added to its query (`LOOK_BREAK=exposure` adds `exposure=2`). */
export function withQuery(page: string, extra: string): string {
  if (!extra) return page;
  return page + (page.includes('?') ? '&' : '?') + extra;
}

/** capture.py shot argument: `<name>:<shot>` names the saved file. */
export function shotArg(f: FrameSpec): string {
  return `${f.name}:${f.shot}`;
}

/** Test flags `LOOK_BREAK` understands: each deliberately breaks the look so the gate can be shown to fail. */
export const BREAKS: Record<string, string> = {
  exposure: 'exposure=2',
};
