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
  { label: 'Drive, Sail or Fly: pick a way', keys: [[k('G', 'KeyG'), k('B', 'KeyB'), k('T', 'KeyT')]] },
  { label: 'Map', keys: [[k('M', 'KeyM')]] },
  { label: 'Pause', keys: [[k('P', 'KeyP')]] },
  { label: 'Sound on or off', keys: [[k('N', 'KeyN')]] },
  { label: 'Missions', keys: [[k('J', 'KeyJ')]] },
  { label: 'Take a photo', keys: [[k('F', 'KeyF')]] },
  { label: 'Turn the view (E too, away from vehicles)', keys: [[k('Q', 'KeyQ')]] },
  { label: 'Tilt the view', keys: [[k('PgUp', 'PageUp'), k('PgDn', 'PageDown')]] },
  { label: 'Back to the map camera', keys: [[k('V', 'KeyV')]] },
];

/** The map camera (Explore): what the controls card lists while it is the active camera. */
export const EXPLORE_CONTROLS: readonly ControlRow[] = [
  { label: 'Pan', keys: [[k('W', 'KeyW'), k('A', 'KeyA'), k('S', 'KeyS'), k('D', 'KeyD')], [k('↑', 'ArrowUp'), k('←', 'ArrowLeft'), k('↓', 'ArrowDown'), k('→', 'ArrowRight')]] },
  { label: 'Turn', keys: [[k('Q', 'KeyQ'), k('E', 'KeyE')]] },
  { label: 'Zoom in, out', keys: [[k('R', 'KeyR'), k('F', 'KeyF')]] },
  { label: 'Tilt', keys: [[k('PgUp', 'PageUp'), k('PgDn', 'PageDown')]] },
  { label: 'Face north', keys: [[k('N', 'KeyN')]] },
  { label: 'Home view', keys: [[k('Home', 'Home')]] },
  { label: 'Walk here', keys: [[k('V', 'KeyV')]] },
  { label: 'Map', keys: [[k('M', 'KeyM')]] },
  { label: 'Pause', keys: [[k('P', 'KeyP')]] },
  { label: 'Missions', keys: [[k('J', 'KeyJ')]] },
];

/** Keys that count as "the player has started playing": the first of these dismisses the first-load card. */
export const MOVE_CODES: ReadonlySet<string> = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
