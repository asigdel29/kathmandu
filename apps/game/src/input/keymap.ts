/**
 * The keys of the game's actions, which the player can change (the settings card). The game keeps reading the codes it always
 * read (`KeyW`, `Space`, ...): `logical` turns the key the player pressed into the code of the action it is bound to, and a key
 * that an action has left answers to nothing. Keys that are no action's (the arrows, Esc, Enter, the digits) pass unchanged.
 */
import type { Key } from '../ui/strings.ts';

export type ActionId =
  | 'forward' | 'left' | 'back' | 'right' | 'run' | 'jump' | 'enter' | 'horn' | 'drive' | 'sail' | 'fly'
  | 'map' | 'pause' | 'sound' | 'missions' | 'photo' | 'turn' | 'tiltUp' | 'tiltDown' | 'camera';

export interface Action { id: ActionId; label: Key; code: string }

/** One row per action of the controls card, in its order, with the key it answers to by default. */
export const ACTIONS: readonly Action[] = [
  { id: 'forward', label: 'key.forward', code: 'KeyW' },
  { id: 'left', label: 'key.left', code: 'KeyA' },
  { id: 'back', label: 'key.back', code: 'KeyS' },
  { id: 'right', label: 'key.right', code: 'KeyD' },
  { id: 'run', label: 'ctl.run', code: 'ShiftLeft' },
  { id: 'jump', label: 'ctl.jump', code: 'Space' },
  { id: 'enter', label: 'ctl.enter', code: 'KeyE' },
  { id: 'horn', label: 'ctl.horn', code: 'KeyH' },
  { id: 'drive', label: 'key.drive', code: 'KeyG' },
  { id: 'sail', label: 'key.sail', code: 'KeyB' },
  { id: 'fly', label: 'key.fly', code: 'KeyT' },
  { id: 'map', label: 'ctl.map', code: 'KeyM' },
  { id: 'pause', label: 'ctl.pause', code: 'KeyP' },
  { id: 'sound', label: 'ctl.sound', code: 'KeyN' },
  { id: 'missions', label: 'ctl.missions', code: 'KeyJ' },
  { id: 'photo', label: 'ctl.photo', code: 'KeyF' },
  { id: 'turn', label: 'ctl.turnView', code: 'KeyQ' },
  { id: 'tiltUp', label: 'key.tiltUp', code: 'PageUp' },
  { id: 'tiltDown', label: 'key.tiltDown', code: 'PageDown' },
  { id: 'camera', label: 'ctl.backToMap', code: 'KeyV' },
];
const BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
const BY_DEFAULT = new Map(ACTIONS.map((a) => [a.code, a]));
export const isAction = (id: string): id is ActionId => BY_ID.has(id as ActionId);

/** Keys no action can take: the menus, the cards, the pickers and the tour read them as they are. */
export const RESERVED: ReadonlySet<string> = new Set([
  'Escape', 'Enter', 'NumpadEnter', 'Tab', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash', 'KeyL', 'KeyC',
  'Comma', 'Period', 'Home', 'KeyR', 'MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'CapsLock',
  ...Array.from({ length: 10 }, (_, i) => `Digit${i}`), ...Array.from({ length: 10 }, (_, i) => `Numpad${i}`),
]);

const CAPS: Record<string, string> = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', PageUp: 'PgUp', PageDown: 'PgDn', Escape: 'Esc', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', IntlBackslash: '\\' };
/** What a key cap shows for a code: `KeyK` K, `Digit4` 4, `PageUp` PgUp. */
export function capText(code: string): string {
  return CAPS[code] ?? code.replace(/^(Key|Digit|Numpad)/, '').replace(/^Arrow/, '');
}

/** The game's key map. */
export class KeyMap {
  private codes = new Map<ActionId, string>();
  private physical = new Map<string, ActionId>();
  private listeners: Array<() => void> = [];

  constructor(bindings: Partial<Record<ActionId, string>> = {}) {
    this.load(bindings);
  }

  /** Take a whole set of bindings (the saved ones at start); listeners hear of it. */
  use(bindings: Partial<Record<ActionId, string>>): void { this.load(bindings); this.changed(); }

  private load(bindings: Partial<Record<ActionId, string>>): void {
    this.codes = new Map(ACTIONS.map((a) => [a.id, bindings[a.id] ?? a.code]));
    this.physical = new Map([...this.codes].map(([id, code]) => [code, id]));
  }

  /** Whether a set of bindings is one the map can take: known actions, free keys, no key twice. */
  static valid(bindings: Record<string, unknown>): boolean {
    const used = new Map(ACTIONS.map((a) => [a.id as string, a.code]));
    for (const [id, code] of Object.entries(bindings)) {
      if (!isAction(id) || typeof code !== 'string' || RESERVED.has(code)) return false;
      used.set(id, code);
    }
    return new Set(used.values()).size === used.size;
  }

  codeOf(id: ActionId): string { return this.codes.get(id)!; }
  /** The action a key is bound to now. */
  owner(code: string): ActionId | undefined { return this.physical.get(code); }

  /** The code the game reads for the key pressed: its action's own code, nothing for a key an action has left, else the key. */
  logical(code: string): string | undefined {
    const id = this.physical.get(code);
    if (id) return BY_ID.get(id)!.code;
    return BY_DEFAULT.has(code) ? undefined : code;
  }

  /** The cap of the key that does what `code` does by default (the controls card and the prompts print it); `cap` for a key that is no action's. */
  capOf(code: string, cap = capText(code)): string {
    const a = BY_DEFAULT.get(code);
    return a ? capText(this.codeOf(a.id)) : cap;
  }

  /** Bind an action to a key. False, and nothing changes, when the key is reserved or another action has it. */
  set(id: ActionId, code: string): boolean {
    if (RESERVED.has(code)) return false;
    const other = this.physical.get(code);
    if (other && other !== id) return false;
    if (this.codeOf(id) === code) return true;
    this.physical.delete(this.codeOf(id));
    this.codes.set(id, code);
    this.physical.set(code, id);
    this.changed();
    return true;
  }

  /** Every action back to its own key. */
  reset(): void {
    if (Object.keys(this.bindings()).length === 0) return;
    this.load({});
    this.changed();
  }

  /** The bindings that differ from the defaults (what the settings keep). */
  bindings(): Partial<Record<ActionId, string>> {
    const out: Partial<Record<ActionId, string>> = {};
    for (const a of ACTIONS) if (this.codeOf(a.id) !== a.code) out[a.id] = this.codeOf(a.id);
    return out;
  }

  onChange(f: () => void): void { this.listeners.push(f); }
  private changed(): void { for (const f of this.listeners) f(); }
}

/** The game's one key map (the settings fill it at start). */
export const keymap = new KeyMap();
