/** The keys the controls card lists, with the `KeyboardEvent.code` each one answers to (checked against Input.ts in the tests). */
export interface Cap { cap: string; code: string }
export interface ControlRow { label: string; /** Groups of caps; a group is one way to do it, groups are alternatives. */ keys: Cap[][] }

const k = (cap: string, code: string): Cap => ({ cap, code });

export const CONTROLS: readonly ControlRow[] = [
  { label: 'Move', keys: [[k('W', 'KeyW'), k('A', 'KeyA'), k('S', 'KeyS'), k('D', 'KeyD')], [k('↑', 'ArrowUp'), k('←', 'ArrowLeft'), k('↓', 'ArrowDown'), k('→', 'ArrowRight')]] },
  { label: 'Run', keys: [[k('Shift', 'ShiftLeft')]] },
  { label: 'Jump, handbrake, flap harder', keys: [[k('Space', 'Space')]] },
  { label: 'Enter or leave a vehicle', keys: [[k('E', 'KeyE')]] },
  { label: 'Horn', keys: [[k('H', 'KeyH')]] },
  { label: 'Drive, Sail or Fly: pick a way', keys: [[k('V', 'KeyV'), k('B', 'KeyB'), k('G', 'KeyG')]] },
  { label: 'Map', keys: [[k('M', 'KeyM')]] },
  { label: 'Pause', keys: [[k('P', 'KeyP')]] },
  { label: 'Sound on or off', keys: [[k('N', 'KeyN')]] },
  { label: 'Missions', keys: [[k('J', 'KeyJ')]] },
  { label: 'Take a photo', keys: [[k('F', 'KeyF')]] },
];

/** Keys that count as "the player has started playing": the first of these dismisses the first-load card. */
export const MOVE_CODES: ReadonlySet<string> = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
