import type { Key } from './strings.ts';

/** The keys the controls card lists, with the `KeyboardEvent.code` each one answers to (checked against Input.ts in the tests). */
export interface Cap { cap: string; code: string }
/** `label` is the row's key in the text table (`strings.ts`). */
export interface ControlRow { label: Key; /** Groups of caps; a group is one way to do it, groups are alternatives. */ keys: Cap[][] }

const k = (cap: string, code: string): Cap => ({ cap, code });

export const CONTROLS: readonly ControlRow[] = [
  { label: 'ctl.move', keys: [[k('W', 'KeyW'), k('A', 'KeyA'), k('S', 'KeyS'), k('D', 'KeyD')], [k('↑', 'ArrowUp'), k('←', 'ArrowLeft'), k('↓', 'ArrowDown'), k('→', 'ArrowRight')]] },
  { label: 'ctl.run', keys: [[k('Shift', 'ShiftLeft')]] },
  { label: 'ctl.jump', keys: [[k('Space', 'Space')]] },
  { label: 'ctl.enter', keys: [[k('E', 'KeyE')]] },
  { label: 'ctl.horn', keys: [[k('H', 'KeyH')]] },
  { label: 'ctl.pickWay', keys: [[k('G', 'KeyG'), k('B', 'KeyB'), k('T', 'KeyT')]] },
  { label: 'ctl.map', keys: [[k('M', 'KeyM')]] },
  { label: 'ctl.pause', keys: [[k('P', 'KeyP')]] },
  { label: 'ctl.sound', keys: [[k('N', 'KeyN')]] },
  { label: 'ctl.missions', keys: [[k('J', 'KeyJ')]] },
  { label: 'ctl.photo', keys: [[k('F', 'KeyF')]] },
  { label: 'ctl.turnView', keys: [[k('Q', 'KeyQ')]] },
  { label: 'ctl.tiltView', keys: [[k('PgUp', 'PageUp'), k('PgDn', 'PageDown')]] },
  { label: 'ctl.backToMap', keys: [[k('V', 'KeyV')]] },
];

/** The map camera (Explore): what the controls card lists while it is the active camera. */
export const EXPLORE_CONTROLS: readonly ControlRow[] = [
  { label: 'ctl.pan', keys: [[k('W', 'KeyW'), k('A', 'KeyA'), k('S', 'KeyS'), k('D', 'KeyD')], [k('↑', 'ArrowUp'), k('←', 'ArrowLeft'), k('↓', 'ArrowDown'), k('→', 'ArrowRight')]] },
  { label: 'ctl.turn', keys: [[k('Q', 'KeyQ'), k('E', 'KeyE')]] },
  { label: 'ctl.zoom', keys: [[k('R', 'KeyR'), k('F', 'KeyF')]] },
  { label: 'ctl.tilt', keys: [[k('PgUp', 'PageUp'), k('PgDn', 'PageDown')]] },
  { label: 'ctl.north', keys: [[k('N', 'KeyN')]] },
  { label: 'ctl.home', keys: [[k('Home', 'Home')]] },
  { label: 'ctl.walkHere', keys: [[k('V', 'KeyV')]] },
  { label: 'ctl.map', keys: [[k('M', 'KeyM')]] },
  { label: 'ctl.pause', keys: [[k('P', 'KeyP')]] },
  { label: 'ctl.missions', keys: [[k('J', 'KeyJ')]] },
];

/** Keys that count as "the player has started playing": the first of these dismisses the first-load card. */
export const MOVE_CODES: ReadonlySet<string> = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
