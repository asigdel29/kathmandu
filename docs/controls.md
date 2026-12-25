# Controls: keyboard, gamepad and touch

This note gives the mapping of each input device and the rules the input path obeys.
The code is in `apps/game/src/input/`. The part that loads after the first frame is `apps/game/src/late/controlsKit.ts`.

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

No screen needs a keyboard:

- Tap the minimap to open the map. One finger pans the map and two fingers zoom it. The `Close` button shuts the map.
- Tap the missions tag, or the mission card, to open the mission list. The list has `Abandon` and `Close` buttons.
- The search card, the landmarks card and the Drive picker each have a `Close` button.

When the window loses focus or the phone turns, each held button and the stick let go.

Each button is 44 px or more on each side. A card that is taller than the screen scrolls. A pinch does not zoom the page.

On a phone on its side (500 px of height or less), the camera buttons lie in one row and the speed tag is in the bottom middle.
Layers, the minimap, the missions tag and the waypoint tag are between the two thumbs.

On a phone on its side with the bars of the browser (less than 360 px of height), the `Explore` and `Drive` buttons go.
The camera cluster and the mode bar do the same actions. The mode bar and the camera cluster share the second row.
The speed tag is also between the two thumbs, at the right.

On a phone (600 px of width or less when upright, 500 px of height or less on its side), the step tag and the toasts use the row
of the place name, one at a time. The toast comes first. A second toast waits for the first, and then shows for its full time.
The place name does not show at that time. The counter is in the row of the clock. The clock shows the time only.
The mission prompt, the mission banner and the activity tag use the same row, in a small size. A toast takes the row while it shows.
The step tag takes the row from the activity tag until you do the step. The mission banner takes the row from the step tag
and from the activity tag. Upright, the mission prompt moves below the activity tag. On its side, the prompt takes the row,
and the activity tag does not show. A tablet on its side that is less than 700 px high does the same.
The banner of the aircraft feed does not show. The Air traffic row of Layers says `feed down`.
At less than 360 px of height and 600 px or less of width, the clock also goes while a message shows.
The pickers use the full height at the right side.

On a tablet, the mission cards, the activity tag and the step tag have rows below the mode bar. The prompt is below the activity tag. Layers is beside the compass.
The banner of the aircraft feed is below the camera cluster. Up to 900 px of width, the clock shows the time only.

On a touch screen, the controls card lists the moves of the thumbs and no keys.
A keyboard or a mouse on a touch screen does not put key names in the tags.

## The prompt for the action in reach

One HUD tag at the bottom centre names the action that the interact control does now:
"Enter Taxi" (or "Ride Motorbike") on foot beside a vehicle, "Step out" in a vehicle or a glider, "Step ashore" in a boat.

- The tag shows the control of the device that the player used last: the E key (or the key that the player set), or the A button of a gamepad.
- A key of the keyboard or a mouse press sets the keys. A gamepad button or stick sets the gamepad. A finger sets touch.
- On touch the layout has its own Enter and Exit button, so no tag shows.
- The game checks the reach (`ENTER_RADIUS_M`, 3 m) once in each frame. The tag uses that check, so it shows in the frame in which a vehicle comes in reach.
- The tag does not show while the game is paused. In a boat it shows only when a bank is in reach.
- A gamepad button or a touch button does its action also when the player moves that action to a different key.
- The toasts show above the tag.
- The tag does not animate. It shows and hides in place.
- The text comes from the interface text table, in English or Nepali. `actionPrompt` in `apps/game/src/ui/actionPrompt.ts` selects it.

## The first-run steps

A first visit shows three steps, one at a time, as a paper tag near the top centre: move, turn the view, get in a vehicle.
The code is in `apps/game/src/ui/firstSteps.ts`.

- A step completes when the player does the action. The game reads the result, not the key.
  The walker moves 1 m or the map view pans. The view turns 15 degrees. The player is in a vehicle or a boat.
- An action of a different step changes nothing.
- The tag shows the control of the device that the player used last. On touch, it names no keyboard key.
- The tag shows on foot and on the map camera. It does not show in a ride, in a pause or in a menu.
- The tag does not stop the world and does not animate.
- The tag covers no control and does not cover the walker. With a mouse or a keyboard it takes the place of the idle missions hint. On touch the hint stays, because it opens the mission list.
- After 3 minutes on the screen with one step, over all visits, the tag goes away for good (`stepTime` in the save).
- The save entry keeps the step still to do (`firstStep`). After the last step it keeps `controlsSeen`.
  A save with `controlsSeen` shows no step.
- The full controls card is in the pause menu.

## The jump on foot

`Space`, the right bumper and the touch `Jump` button hold the same key, so the three devices give the same jump.
The code is in `apps/game/src/player/Character.ts`. The times are times of the simulation, in fixed steps of 1/60 s.

- Hold the key for the full jump, about 1.5 m. Tap the key for a short hop, about 0.6 m.
- Coyote time: a press starts a jump for 0.1 s after the walker leaves an edge.
- Jump buffer: the walker keeps a press for 0.12 s. A press in the air before a landing starts a jump in the landing step.
- One jump only: a second press in the air does nothing.

## Haptics

The code is in `apps/game/src/input/haptics.ts`. It loads as a late part of its own (`late/hapticsKit.ts`), only when a
gamepad is connected or the pointer is coarse. A desktop with a mouse does not load it. The controls part
(`late/controlsKit.ts`) then gives it the game state once a frame.

| Event | Pulse | Strength (strong, weak motor) |
|---|---|---|
| Crash | 60-200 ms, longer for a harder crash | 0.25-1, from the speed lost (full at 14 m/s) |
| Landing (the taxi or the walker after a jump, a drop or a ramp) | 72-160 ms, longer for a harder landing | 0.2-1, 0.24-0.6, from the speed down at the ground (none under 4 m/s, full at 12 m/s) |
| Enter or exit a ride | 30 ms | 0, 0.35 |
| Fare paid, delivery made, ride done | 70 ms | 0.2, 0.6 |

- A crash is a loss of at least 3 m/s in one frame, at 20 m/s² or more. Braking is much less. The bounce in the next 0.5 s is part of the same crash.
- A gamepad gets `vibrationActuator.playEffect('dual-rumble', ...)`. Without a pad, a touch device gets `navigator.vibrate`.
  A browser with neither gets nothing.
- No pulse starts within 80 ms of the last pulse.
- A landing is a fall that the ground stops: the vertical speed gains 20 m/s² or more. Under 4 m/s down (a kerb, a step,
  a hop on the spot) it gives no pulse. The springs' bounce after it is the same landing (0.5 s).
- A landing in the same moment as a crash (a frame either side) plays only the crash pulse.
- The first frames of the game give no pulse: a start in a vehicle is not a door.
- Reduced motion turns all pulses off. So does the `Haptics` switch in the pause menu (stored as `ktm.haptics`).
  The switch shows when the haptics part has loaded.

## Narrow screens

Below 600 px of width the top cards are in rows, so that no card is on a different card (`apps/game/src/ui/narrowHud.css`).
All the edge cards obey the safe-area insets of the device.

## Tests

- `bun run test`: `jumpFeel.test.ts` (coyote time, the jump buffer, the short hop), `padMap.test.ts` (dead zones, button table), `virtualStick.test.ts` (stick maths), `KeyLatch.test.ts`, `Input.test.ts` (analog input).
- `bun run e2e`: `controls.spec.ts` uses touch events and a mock gamepad to exit a taxi, walk, enter, drive and exit.
- `bun run e2e`: `phone.spec.ts` uses each screen by touch at 390x844 and 844x390. At each phone and tablet size it compares all parts of the HUD and finds small targets.
- `bun run e2e`: `jump.spec.ts` compares a held `Space` with a tap.
- `bun run test`: `haptics.test.ts` (each event's pulse, the 80 ms limit, crash and braking, landings, a browser with no device).
- `bun run e2e`: `haptics.spec.ts` drives the taxi into a wall with a stub gamepad: one rumble, and none with reduced motion.
  It also drops the taxi and then the walker 3 m: one rumble for each landing, and none with reduced motion.
