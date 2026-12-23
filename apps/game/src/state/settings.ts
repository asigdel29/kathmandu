/**
 * The player's settings: text size, motion comfort, the key map and the language. They live in their own storage entry with a
 * version (`ktm.settings`), not in the save: a new save or `?reset=1` keeps them. An entry that does not parse, or is of
 * another version, gives the defaults; a field that is wrong gives that field's default.
 */
import { keymap, KeyMap, type ActionId } from '../input/keymap.ts';

export const SETTINGS_KEY = 'ktm.settings';
export const SETTINGS_VERSION = 1;
export const TEXT_SCALES = [1, 1.25, 1.5] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

/** `null`: follow the system's reduced-motion setting. */
export interface MotionChoice { shake: boolean | null; lead: boolean | null; ui: boolean | null }
export interface Settings {
  text: TextScale;
  motion: MotionChoice;
  /** The actions whose key differs from the default. */
  keys: Partial<Record<ActionId, string>>;
  lang: 'en' | 'ne' | null;
}

export const DEFAULT_SETTINGS: Settings = { text: 1, motion: { shake: null, lead: null, ui: null }, keys: {}, lang: null };

interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const choice = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

export function parseSettings(raw: string | null | undefined): Settings {
  let j: unknown;
  try { j = JSON.parse(raw ?? ''); } catch { return structuredClone(DEFAULT_SETTINGS); }
  if (!isObj(j) || j.v !== SETTINGS_VERSION) return structuredClone(DEFAULT_SETTINGS);
  const m = isObj(j.motion) ? j.motion : {};
  const keys = isObj(j.keys) ? Object.fromEntries(Object.entries(j.keys).filter(([id, c]) => KeyMap.valid({ [id]: c }))) : {};
  return {
    text: TEXT_SCALES.find((s) => s === j.text) ?? 1,
    motion: { shake: choice(m.shake), lead: choice(m.lead), ui: choice(m.ui) },
    keys: KeyMap.valid(keys) ? keys : {},
    lang: j.lang === 'en' || j.lang === 'ne' ? j.lang : null,
  };
}

export function loadSettings(store: Store | undefined): Settings {
  try { return parseSettings(store?.getItem(SETTINGS_KEY)); } catch { return structuredClone(DEFAULT_SETTINGS); }
}

export function saveSettings(store: Store | undefined, s: Settings): void {
  try { store?.setItem(SETTINGS_KEY, JSON.stringify({ v: SETTINGS_VERSION, ...s })); } catch { /* storage denied */ }
}

/** What moves: the player's choice, or what the system asks for (reduced motion turns each off). */
export function applyMotion(m: MotionChoice, systemReduced: boolean): { shake: boolean; lead: boolean; ui: boolean } {
  return { shake: m.shake ?? !systemReduced, lead: m.lead ?? !systemReduced, ui: m.ui ?? !systemReduced };
}

// ---- the settings of this page: read once at start, changed by the settings card ----------------------------------------

let now: Settings = structuredClone(DEFAULT_SETTINGS);
let store: Store | undefined;
const listeners: Array<(s: Settings) => void> = [];
const calm = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What moves now, from the settings and the system. */
export const motionNow = (): { shake: boolean; lead: boolean; ui: boolean } => applyMotion(now.motion, calm());
export const settingsNow = (): Settings => now;
export function onSettings(f: (s: Settings) => void): void { listeners.push(f); }

/** Put the settings on the page: the text size variable, the interface motion mark. */
function apply(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--ui-text', String(now.text));
  root.dataset.text = String(now.text);
  const ui = now.motion.ui;
  if (ui === null) delete root.dataset.uiMotion; else root.dataset.uiMotion = ui ? 'on' : 'off';
}

/** Read the settings at start, fill the key map and lay the settings on the page. */
export function startSettings(st: Store | undefined): Settings {
  store = st;
  now = loadSettings(st);
  keymap.use(now.keys);
  keymap.onChange(() => updateSettings({ keys: keymap.bindings() }));
  apply();
  if (typeof matchMedia === 'function') matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => { for (const f of listeners) f(now); });
  return now;
}

/** Change some settings: kept at once, laid on the page, and told to whoever listens. */
export function updateSettings(patch: Partial<Omit<Settings, 'motion'>> & { motion?: Partial<MotionChoice> }): void {
  now = { ...now, ...patch, motion: { ...now.motion, ...patch.motion } };
  saveSettings(store, now);
  apply();
  for (const f of listeners) f(now);
}
