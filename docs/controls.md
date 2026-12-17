# Controls: keyboard, gamepad and touch

This note gives the mapping of each input device and the rules the input path obeys.
The code is in `apps/game/src/input/`. The part that loads after the first frame is `apps/game/src/late/controlsKit.ts`.

## First visit

Move, turn the view and enter a vehicle. Each tip shows the control for the last device you used.
The guide waits while a menu is open or you are in a ride. You can play without the guide.

- Select Skip to stop the tips.
- Select Pause, then Controls to see the controls for your view.
- Close Controls to return to Pause. This does not change your progress.

The game saves the next action. An old save with `controlsSeen` set to `true` needs no tips.
The `reset=1` option clears the entire save, not only the tips.

## One state path

The keyboard writes the state of the `Input` class. The camera and the physics steps read that state in the same frame.
The gamepad and the touch layout write the same state:

- A button is a key. It sends the key events that the keyboard sends, so each part of the game that obeys a key obeys the button.
- A stick writes `Input.analog`. `Input.moveVector` and `Input.driveAxes` add it to the keys.
- A camera drag and the right stick write `Input.lookDelta`, as the mouse does.

The game calls `Input.poll` at the start of each frame. The poll reads the gamepad and the touch stick before the game reads the state.
Thus a device adds no frame of delay.

The handlers of the touch layout write state only. They read no layout and they write no style.
The stick is a floating stick: its centre is the point where the thumb touched the screen.
All the listeners are passive, apart from the one that stops the long-press menu.

## Actions in reach

Walk within 3 m of a parked vehicle. The tag names the vehicle and shows `E` or the gamepad button `A`.
In a ride, the tag shows how to leave it. A menu hides the tag.
The tag follows the last control you used. A held button does not override a new key press.
Touch uses the `Enter` or `Exit` button instead. Both use the position at the end of the same frame.

## Gamepad

The game reads the first connected gamepad that has the standard layout. You can connect or disconnect a gamepad at any time.
The dead zone of a stick is round, with a radius of 0.18. The dead zone of a trigger is 0.06.

| Control | On foot or in a ride | In Explore (the map camera) |
|---|---|---|
| Left stick | Move; steer. Full travel makes the walker run | Pan |
| Right stick | Turn and tilt the camera | Turn and tilt |
| Right trigger | Throttle | Zoom in |
| Left trigger | Brake, then reverse | Zoom out |
| A | Enter or exit a vehicle | Turn |
| B | - | Photo mode |
| X | Horn | - |
| Y | Map | Map |
| Left bumper | Go to the map camera | Walk here |
| Right bumper | Jump; handbrake; flap harder | Pause the tour |
| Back | Missions | Missions |
| Start | Pause; close a card | Pause; close a card |
| Left stick press | Sound on or off | Face north |
| Right stick press | Take a photo | Zoom out |
| D-pad up, left, right | Drive, Sail and Fly pickers | The same |
| D-pad down | Start with the choice of the open picker | The same |

The table in the code is `PAD_BUTTON_KEYS` in `padMap.ts`.

## Touch

The touch layout shows only when the primary pointer is coarse (`(pointer: coarse)`). A device with a mouse does not show it.

- Left thumb: the stick. It moves the walker and steers a ride. Full travel makes the walker run.
- Other areas of the screen: drag to turn and tilt the camera.
- Right thumb: the buttons of the moment.
  - `Explore` or `Walk`, and `Drive` (the vehicle picker), in each mode.
  - `Enter` near a vehicle. `Exit` in a ride.
  - Forward and brake in a ride. `Horn` in a vehicle. `Jump` on foot and in flight.

In Explore the canvas keeps its own gestures: one finger pans, two fingers zoom, turn and tilt.

On a touch screen the minimap is smaller and is above the stick. The speed tag is above the buttons.

## Narrow screens

Below 600 px of width the top cards are in rows, so that no card is on a different card (`apps/game/src/ui/narrowHud.css`).
All the edge cards obey the safe-area insets of the device.

## Tests

- `bun run test`: `padMap.test.ts` (dead zones, button table), `virtualStick.test.ts` (stick maths), `KeyLatch.test.ts`, `Input.test.ts` (analog input).
- `bun run e2e`: `controls.spec.ts` checks the first visit on a phone and the taxi controls with touch and a gamepad.
- `ui.spec.ts` checks the keyboard steps, the controls card and progress after a reload.
- `prompt.spec.ts` checks the tag and the touch button in the frame that the action changes.
