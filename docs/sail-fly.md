# Sail and Fly

Two more ways to move through the valley, both paper (`docs/paper-spec.md`): a **boat** on the rivers and lakes, and
**flight** over everything. Both keep the diorama lens: the camera follows the rider, looks down at 40-54 degrees on the
water and 35-54 degrees in the air, so no frame ever shows a horizon (the top edge of the frame is 21 degrees below it).

## The mode bar

Walk, Drive, Sail and Fly are four paper tabs on one bar at the top left (`ui/ModeBar.ts`), the same bar that holds the Drive
activities. Drive (G), Sail (B) and Fly (T) each open a picker under their tab: Drive's is the vehicle and activity card
(`ui/DrivePicker.ts`), Sail's and Fly's are small launch lists (`ui/ModePickers.ts`). In the Sail and Fly pickers 1-9
chooses a row; in every picker Esc closes it and a press elsewhere closes it too. At most one picker is open.

| Picker | Rows |
|---|---|
| Drive | the fourteen vehicles in a grid, then the activity (free drive, bus route, taxi fares, momo delivery on the delivery scooter, ride share), then Start driving |
| Sail | Dunga or Pedal boat, then the six launches nearest first (Pashupatinath ghat, Tilganga ghat, Teku Dovan, Tankeshwor, Rani Pokhari, the Taudaha shore) with their distance |
| Fly | the pigeon (from where the player stands) and the three hill launches nearest first (Chandragiri, Phulchowki, Nagarkot) |

Motion follows the interface contract: a key press opens a picker in 0 ms; a pointer press tilts it on its hinge from its
tab in 180 ms (ease-out, `scale(.95)` and opacity from closed); the mode highlight changes at once; nothing in the bar
uses keyframes. `?slowmo=5` multiplies the durations for review. `E` or the Walk tag leaves the mode.

## Sail (`apps/game/src/sail/`)

| File | What it does |
|---|---|
| `waterField.ts` | `WaterField`: the water triangles of every loaded tile in a 16 m hash grid. `contains`, `levelAt`, `nearest`, and `flowAt`: a river is a long thin body of water (anisotropy over 2.2), its current runs along its long axis toward the valley's outlet at up to 0.8 m/s; a lake has none. |
| `rowing.ts` | the stroke: `Rower` (phase, catch, drive, finish, recovery), `strokeThrust` (the push in newtons over the stroke), `meanThrust`, `terminalSpeed`, `oarSweep` and `oarLift` for the hinges. The boat surges once per stroke and glides between. |
| `boat.ts` | `BoatSim`: speed, yaw, drag, the current, and a ring of hull sample points that must stay in the water. A square hit on a bank stops the boat (`BUMP_KEEP`); a glancing one slides along it (`SLIDE_KEEP`). |
| `paperBoat.ts` | the dunga (a folded hull with a printed inside, a painted gunwale in strips, two thwarts, two oars on hinges at the gunwale) and the pedal boat (a rounder hull, a striped hood on two frames, a swan on the bow deck, two pedals on a crank). Two seeded colour variants each. |
| `SailSession.ts` | one play session: the sim and its rig, a calm rock on the water, the hero seated on the thwart (the driving pose). |
| `shore.ts` | `findShore`: where the hero steps ashore (the bank nearest the bow, then the sides). |
| `waterTris.ts` | reads a tile's water mesh as world-space triangles (`LoadedTile.waterTris`). |

W rows: each stroke surges the boat once, and it glides between strokes. S backs water, A and D turn. The boat's speed shows on
the speed tag.

## Fly (`apps/game/src/fly/`)

| File | What it does |
|---|---|
| `thermals.ts` | seeded thermals (a bell of rising air with a ring of sink round it, cloud base 120-210 m over the ground) and `ridgeLift` (wind pushed up a slope, strongest on slopes that face the sun). `thermalLift`, `thermalLiftAt` and `seededThermals` are pure. |
| `flight.ts` | `GliderSim` (about 8:1 at trim, a polar, banked turns that cost height, a landing on any flat), `PigeonSim` (flap to climb, glide to sink, perch), `Flock` (other pigeons that burst away within 7 m and wheel back), `PerchField`. |
| `sky.ts` | the sun's direction by the hour, a valley breeze, the terrain gradient. |
| `perches.ts` | four perches round the eave of every roof flat of a paper temple, and the tops of tall buildings. |
| `paperFlyers.ts` | the pigeon (eight cards: back, keel, two head cards, a crown, a beak, and two wings on shoulder hinges set inside the back card's edge so each root tucks over the back), the paraglider (a canopy of three cards in an arch, two line fans printed as strips, a harness card) and the paper cloud: a puff of four scalloped flats stepped from a cool blue-cream underside to a near-white top, and a bank of three puffs for each thermal. |
| `Pigeons.ts` | the ambient flock that sits on the tiers and rooftops near the player (`?pigeons=0` turns it off). |
| `FlightSession.ts` | the two sessions; the cloud banks float 30 m under their cloud base (their tops about 17 m under it), so a glider climbing a thermal rises level with its cloud and the lens sees both in focus. |

W flaps (pigeon) or speeds the canopy up (glider), S brakes, Space climbs hard (pigeon), A and D turn. A glider lands
anywhere flat: on touchdown the pilot steps out after a few seconds (or E).

## Review hooks

`?sail=dunga&launch=pashupati` and `?fly=glider&launch=chandragiri` start already afloat or aloft.
`__papercraft.ride(action)`, `pigeonAt(x, z, facing)` (perched on the nearest tier, facing a heading), `perchesNear(x, z, r)`, `gliderAt(x, z, aglM, yaw)`,
`thermalNear(x, z)`, `groundAt(x, z)` and `flightNow()` drive a capture on the fixed clock.

## Tests

`waterField`, `rowing`, `boat`, `shore`, `waterTris`, `thermals` (the lift function), `flight`, `sky`, `perches`,
`paperBoat` and `paperFlyers` (including `clips()` for the wings at every flap phase) each have a `.test.ts` beside
them; `modes/` tests the pickers, the launch points and the URL switches; `FollowCamera.test.ts` holds the 35-degree
flying pitch and the 21-degree no-horizon margin.
