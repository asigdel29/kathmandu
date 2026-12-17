/** The next action on a first visit and the shortest way to do it with the current controls. */
import type { InputDevice } from '../input/DeviceWatch.ts';
import type { ControlsMode } from '../input/TouchControls.ts';

/** The action still to do. An absent step means that the player finished or skipped the guide. */
export type FirstStep = 'move' | 'look' | 'enter';

/** An early or repeated action cannot skip a step or undo one. */
export function advanceStep(step: FirstStep | undefined, action: FirstStep | 'skip'): FirstStep | undefined {
  if (action === 'skip') return undefined;
  if (step !== action) return step;
  if (step === 'move') return 'look';
  if (step === 'look') return 'enter';
  return undefined;
}

/** The map and the street use different gestures. In reach, the action tag already names the key or pad button. */
export function stepHint(step: FirstStep, mode: ControlsMode, device: InputDevice, near: boolean): string | undefined {
  if (mode !== 'walk' && mode !== 'explore') return undefined;
  if (step === 'move') {
    if (device === 'touch') return mode === 'explore' ? 'Drag to move the map' : 'Drag the left stick to walk';
    return device === 'pad' ? 'Move with the left stick' : 'Move with WASD or the arrows';
  }
  if (step === 'look') {
    if (device === 'touch') return mode === 'explore' ? 'Twist two fingers to turn' : 'Drag on the right to turn';
    return device === 'pad' ? 'Turn with the right stick' : 'Hold Q to turn the view';
  }
  if (near) return device === 'touch' ? 'Tap the vehicle button to get in' : undefined;
  if (device === 'touch') return 'Tap Drive, then Start driving';
  return device === 'pad' ? 'D-pad: up for Drive, down to start' : 'Press G, then Enter to drive';
}
