import type { EN_LATE } from './strings.late.ts';

/**
 * Every line of interface text, by key, in English, and the functions that print it in the player's language.
 * The Nepali table (`strings.ne.ts`) is its own chunk: it loads only when Nepali is the language, before the
 * interface is built (`useLang`). Place names are not here: they come from the map in both scripts and are printed
 * as they are, Devanagari first and Latin below.
 *
 * `{name}` in a text is filled from `vars`; a number there is written with the language's digits (`num`).
 * A key cap in a text (`{k}`) is the key the action answers to, so a remapped key prints right.
 */
export const EN = {
  'fmt.npr': 'NPR {n}',
  'fmt.m': '{n} m',
  'fmt.km': '{n} km',
  'pause.title': 'Paused',
  'pause.resume': 'Resume',
  'pause.controls': 'Controls',
  'pause.soundOn': 'Sound: on',
  'pause.soundOff': 'Sound: off',
  'controls.title': 'Controls',
  'controls.gotIt': 'Got it',
  'controls.stays': 'This stays under Pause › Controls.',
  'ctl.move': 'Move',
  'ctl.run': 'Run',
  'ctl.jump': 'Jump, handbrake, flap harder',
  'ctl.enter': 'Enter or leave a vehicle',
  'ctl.horn': 'Horn',
  'ctl.pickWay': 'Drive, Sail or Fly: pick a way',
  'ctl.map': 'Map',
  'ctl.pause': 'Pause',
  'ctl.sound': 'Sound on or off',
  'ctl.missions': 'Missions',
  'ctl.photo': 'Take a photo',
  'ctl.turnView': 'Turn the view (E too, away from vehicles)',
  'ctl.tiltView': 'Tilt the view',
  'ctl.backToMap': 'Back to the map camera',
  'ctl.pan': 'Pan',
  'ctl.turn': 'Turn',
  'ctl.zoom': 'Zoom in, out',
  'ctl.tilt': 'Tilt',
  'ctl.north': 'Face north',
  'ctl.home': 'Home view',
  'ctl.walkHere': 'Walk here',
  'hud.sky': 'Sky and weather',
  'hud.pause': 'Pause ({k})',
  'hud.sound': 'Sound ({k})',
  'hud.time': 'Game time',
  'hud.kmh': 'km/h',
  'hud.live': 'live',
  'hud.play': 'play',
  'hud.waypoint': 'waypoint {d}',
  'hud.up': '{n} m up',
  'hud.vehicle': '{n} vehicle',
  'hud.vehicles': '{n} vehicles',
  'mode.aria': 'Mode',
  'tip.walk': 'Get out and walk',
  'tip.drive': 'Pick a vehicle and an activity ({k})',
  'tip.sail': 'Row a dunga or pedal a swan boat ({k})',
  'tip.fly': 'Be a pigeon or fly a paraglider ({k})',
  'cam.walk': 'Walk',
  'cam.walkAria': 'Walk here ({k})',
  'cam.exit': 'Exit',
  'cam.exitAria': 'Back to the map camera ({k})',
  'cam.north': 'Face north ({k})',
  'cam.home': 'Home view ({k})',
  'ex.counterAria': 'Landmarks, {n} visited ({k})',
  'ex.counterTitle': 'Landmarks ({k})',
  'ex.searchBtn': 'Search places ({k})',
  'ex.photoBtn': 'Photo mode ({k})',
  'toast.landmark': 'Landmark {a} of {n}',
  'sky.aria': 'Sky',
  'sky.liveClock': 'Live clock',
  'sky.playDay': 'Play day',
  'sky.clearAir': 'Preview clear air',
  'sky.clock': 'Clock',
  'sky.weather': 'Weather',
  'sky.air': 'Air',
  'sky.tihar': 'Tihar lights are on.',
  'sky.source': 'Weather and air: Open-Meteo.com (CC BY 4.0).',
  'sky.offline': 'Offline: showing a default dusty sky.',
  'weather.live': 'Live',
  'weather.clear': 'Clear',
  'weather.overcast': 'Overcast',
  'weather.rain': 'Rain',
  'weather.mist': 'Mist',
  'layers.title': 'Layers',
  'layers.air': 'Air traffic',
} as const;

/** Every key: the first frame's (`EN`, here) and the rest (`EN_LATE`, which comes with the code that prints it). */
export type Key = keyof typeof EN | keyof typeof EN_LATE;
export type Table = Record<Key, string>;
export type Lang = 'en' | 'ne';
export type Vars = Record<string, string | number>;

/** The language a player picked; `?lang=` wins for a visit. */
export const LANG_KEY = 'ktm.lang';
/** Nepali names its digits: a browser's own default for `ne` can be the Latin ones. */
const LOCALE: Record<Lang, string> = { en: 'en-US', ne: 'ne-NP-u-nu-deva' };

let current: Lang = 'en';
/** The English text known so far: the first frame's, then each late part as its chunk arrives. */
const english: Partial<Table> = { ...EN };
let table: Partial<Table> = english;

/** A late part of the English table (`strings.late.ts`) joins it. */
export function addEnglish(part: Partial<Table>): void { Object.assign(english, part); }

export const lang = (): Lang => current;
export const locale = (): string => LOCALE[current];

/** The language to use: the URL (`?lang=ne`), then the stored setting, then the first of the browser's languages that the game has; English otherwise. */
export function pickLang(o: { search?: string; stored?: string | null; languages?: readonly string[] }): Lang {
  for (const l of [new URLSearchParams(o.search).get('lang'), o.stored, ...(o.languages ?? []).map((x) => x.slice(0, 2).toLowerCase())]) if (l === 'en' || l === 'ne') return l;
  return 'en';
}

/** Switch the tables (Nepali loads as its own chunk) and mark the page with the language. */
export async function useLang(l: Lang, doc: { documentElement: { lang: string } } | undefined = globalThis.document): Promise<void> {
  setTable(l, l === 'ne' ? (await import('./strings.ne.ts')).NE : undefined);
  if (doc) doc.documentElement.lang = l;
}

/** Set the language and its table without loading a chunk (the tests; `useLang` after the load). */
export function setTable(l: Lang, t?: Table): void { current = l; table = t ?? english; numbers.length = 0; }

/** The number formats of the language, by digits after the point. */
const numbers: Intl.NumberFormat[] = [];

/** A whole number, or one with `digits` after the point, in the language's digits and grouping. */
export function num(n: number, digits = 0): string {
  const s = (numbers[digits] ??= new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })).format(n);
  // a browser built with less locale data (a headless one) writes Latin digits for Nepali too
  return current === 'ne' ? s.replace(/[0-9]/g, (d) => String.fromCharCode(0x966 + +d)) : s;
}

/** Rupees: "NPR 1,234" in English, "रु १,२३४" in Nepali. */
export const npr = (n: number): string => t('fmt.npr', { n: Math.round(n) });

/** "850 m", "1.2 km" (Nepali: "८५० मि.", "१.२ कि.मि."). */
export const distance = (m: number): string => (m < 999.5 ? t('fmt.m', { n: Math.round(m) }) : t('fmt.km', { n: num(m / 1000, 1) }));

/** The text of `key` in the current language, with `{name}` filled from `vars`. */
export function t(key: Key, vars?: Vars): string {
  const s = table[key] ?? english[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (all, name: string) => { const v = vars[name]; return v === undefined ? all : typeof v === 'number' ? num(v) : v; }) : s;
}

/** One of two texts by a count (`{n}` is the count). Nepali uses one form; its table gives both keys the same text. */
export function plural(n: number, one: Key, other: Key, vars?: Vars): string {
  return t(n === 1 ? one : other, { ...vars, n });
}
