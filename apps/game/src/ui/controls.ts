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

/** Actions available under the thumbs, including the modes shared by both cameras. */
type TouchRow = readonly [control: string, action: string];

/** The mode bar and the buttons beside the clock stay in both views. */
const TOUCH_COMMON: readonly TouchRow[] = [
  ['Drive', 'Choose a vehicle, then tap Start driving.'],
  ['Sail or Fly', 'Choose a boat or a flight.'],
  ['Pause', 'Tap the pause button beside the clock.'],
  ['Sound', 'Tap the speaker to mute or unmute.'],
];

/** The free camera has gestures instead of a stick. */
export const TOUCH_EXPLORE: readonly TouchRow[] = [
  ['Move the map', 'Drag with one finger.'],
  ['Turn the view', 'Twist two fingers.'],
  ['Zoom', 'Pinch or spread two fingers.'],
  ['Tilt the view', 'Slide two fingers up or down.'],
  ['Walk', 'Start near the centre of the view.'],
  ...TOUCH_COMMON,
];

/** A ride replaces the Jump button with the controls for that ride. */
export const TOUCH_WALK: readonly TouchRow[] = [
  ['Move or steer', 'Drag the left stick. Push it all the way to run.'],
  ['Turn or tilt', 'Drag on the right side of the screen.'],
  ['Jump', 'Jump on foot or flap in flight.'],
  ['Enter or Exit', 'Get in near a parked vehicle or leave your ride.'],
  ['Forward', 'Hold the up arrow.'],
  ['Brake', 'Hold the down arrow to stop, then reverse.'],
  ['Horn', 'Sound the horn in a vehicle.'],
  ['Explore', 'Return to the map camera.'],
  ...TOUCH_COMMON,
];

/** Movement keys for both the free camera and the walker. */
export const MOVE_CODES: ReadonlySet<string> = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
