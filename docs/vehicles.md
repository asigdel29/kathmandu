# Vehicles

The fourteen vehicle types (`tempo`, `taxi`, `motorbike`, `micro`, `bus`, `truck`, `scooter`, `rickshaw`, `bolero`, `police`, `localbus`, `ebus`, `delivery`, `tractor`) are paper constructions: printed cards
and folded prisms on the same kit as the rest of the valley (`apps/game/src/paper/`, see `docs/paper-spec.md`). There
are no vehicle model files; nothing under `apps/game/public/` is loaded for them.

Both the drivable vehicle (`apps/game/src/vehicles/Vehicle.ts`) and ambient traffic
(`apps/game/src/traffic/Traffic.ts`) build from the same templates.

## The roster

| Type | What it is | Tuning (m) | Seat | Traffic weight |
|---|---|---|---|---|
| `tempo`, `taxi`, `micro`, `bus`, `truck`, `motorbike` | as before; the truck is a Tata-style body with a painted shield (`shieldPaint`) on its cab and a printed front panel | `world/vehicles.json` | car (bike for the motorbike) | the cars and buses share the rest |
| `scooter` | step-through two-wheeler: leg shield, floorboard card, seat, bars | 1.8 x 0.55 | bike | scooter, motorbike and delivery together 40 % |
| `delivery` | a scooter with a momo box on a rear rack (a printed steamer stack, no lettering) | 2.0 x 0.62 | bike | within the 40 % |
| `rickshaw` | a small three-wheeler, open at the sides | 2.6 x 1.1 | car | few |
| `bolero` | a boxy jeep, a spare wheel card on the tailgate, a roof rack | 3.9 x 1.75 | car | few |
| `police` | the jeep with a light bar carrying a blue pane (glows `#6FA8FF` at night) and a brick pane; a spare wheel card on its tailgate | 3.9 x 1.75 | car | rare |
| `localbus` | a short bus: a tall printed box behind a low open cab, a destination board left blank | 6.6 x 2.1 | car | few |
| `ebus` | the long electric bus: a flat battery pod on the roof | 9.0 x 2.45 | car | rare |
| `tractor` | a cab on four physics wheels (two big rear, two small front) plus a trailer on two more discs; six visual wheels on four rays | 6.4 x 1.8 | car | rare |

Every type has two seeded colour variants (`vehicleSpec`) and one accent, marigold or prayer-flag blue. Two-wheelers
seat their rider astride (`TWO_WHEELERS` in `traffic/mix.ts`); the discs of a type with more visual wheels than physics
rays spin by `spinScale` (the tuning radius over the disc radius) and drop to touch the ground (`drop`).

`?garage=1` parks one of every type in a row ahead of the start (the roster check); `?garage=scooter,bus` takes a list.
Seven at a time is what a software renderer holds.

## Files

| File | What it does |
|---|---|
| `vehicles/wheels.ts` | `wheelLayout(type, tuning)`: the physics wheel mounts (ray index = wheel index). Pure. |
| `vehicles/vehicleSpec.ts` | `vehicleSpec(type, seed)`: the variant (0 or 1, one bit of a seed hash) and the palette hexes its prints use. Pure data: same type and seed give the same spec. |
| `vehicles/vehicleLayout.ts` | `vehicleLayout(type, tuning)`: every part in metres (prisms, floor and dash cards, the motorbike profile, lamps, wheels), and the seat points. Pure. |
| `vehicles/paperVehicle.ts` | Builds the printed template per (type, variant) once, clones it per vehicle, and drives the rig. |
| `vehicles/seats.ts` | `seatOffset(type)`: the point on the floor under the seated driver's hips, in the vehicle's ground frame. |
| `vehicles/Vehicle.ts` | The drivable vehicle: controls and steering as before; its rigid body (`vehicles/VehicleBody.ts`) is made when the physics engine is up (`attach`), until then it is a visual only; the paper rig is synced to the physics wheels. |
| `physics/PhysicsHost.ts` | Rapier in its own chunk, loaded on the first call of `preload()` (the Drive picker opens, or the hero comes within 10 m of a vehicle) or of `startDriving`. Holds the world for the vehicles and the kinematic boxes of traffic and parked vehicles (`KinematicBoxes`); the hero on foot never needs it. |
| `traffic/Traffic.ts` | The simulation (`TrafficSim`, unchanged) and its view: one rig per car, drivers seated, kinematic colliders. |

## Frame and sizes

Metres. The origin is on the ground under the footprint centre, +Z forward, +X the vehicle's left (the vehicle drives
on the left). Sizes come from `world/vehicles.json`; the wheel mounts from `wheelLayout()`, and each wheel's hub sits at
`y = wheelRadius`.

## The construction

- **Bodies**: a prism fold (`prismFold`) for each walled part, with printed walls. Open tubs (`roof: 'none'`) carry the
  driver; closed boxes (`roof: 'flat'`) sit behind the driver seat: taxi (rear cabin), micro and tempo (passenger box),
  bus (a tall box behind a low open cab), truck (an open cab, then a cargo bed of low walls). The taxi and the micro
  close their front with a low bonnet (`kind: 'hood'`) ahead of the dashboard, never over the driver. Lids are printed
  with an inset panel, ribs, a row of rivets and a vent hatch; floors are timber boards with a runner in the accent.
  Floors and dashboards are
  horizontal and vertical cards. Windows are printed lit panes (`P.glow`), never holes.
- **Motorbike**: a profile card in the YZ plane, a tank prism, a seat card and a bars card, two wheel cards.
- **Lamps**: a small printed pane just proud of the front wall (warm headlight glow) and of the back wall (red tail
  glow), registered with `registerGlow` so they light at night.
- **Wheels**: a disc card standing in the YZ plane, printed tyre ring, hub and five accent spokes, printed on both
  faces. Each wheel is a pivot (steer yaw) with a spin (roll about the X axle). The roll comes from the physics wheel
  rotation when driven, and from speed over radius in traffic.
- **Body roll**: the body hangs in a `tilt` group pivoted at axle height on the Z axis. It rolls at most 3 degrees into
  turns: the drivable car from steer angle x speed, traffic from yaw rate x speed, both smoothed. The motorbike keeps
  its own lean (`leanMaxDeg`) on its lean pivot instead.
- **Variants**: two per type, picked by `variantOf(seed)`. A drivable vehicle seeds from its spawn position; a traffic
  car from its id. Each type has one accent (marigold or flag blue) against its base.

## Scene graph

```
root                      ground frame
  tilt                    rotation.z = roll; origin at axle height
    body                  printed prisms, floors, dash, lamps
    seatFrame             the seat node: ground origin (cars) or the rider's hip (motorbike)
      driver              a seated puppet at seatOffset(type)
  wheel-pivot-i           at the hub; rotation.y = steer
    wheel-spin-i          rotation.x = roll
```

A clone of a template shares its geometry and materials, so a traffic car is a handful of draws and no print. Rigs are
found again by name after a clone (`userData` functions do not survive one).

## Driving the rig

- `Vehicle`: `seatFrame` is exposed; `main.ts` passes it to `player.setDriving(v.seatFrame, seatOffset(v.type))` so the
  hero rides the body and rolls with it. The camera stays the diorama camera.
- `Traffic`: each car is positioned on its lane centre (`root.position`, `root.rotation.y`), its tilt set by
  `setRoll`, its wheels by spin and steer, and a seated driver is cloned into its seat node. Drivers are busts of the
  kurta, jeans or sari kinds chosen by car id; a motorbike carries a full rider seated on the bike.

## Acceleration and coast

Each vehicle in `world/vehicles.json` has three values for the drive along its length:

- `torqueCurve`: the share of `engineForce` at each share of the top speed, as [speed share, force share] points. It starts at [0, 1] (the full force at rest) and ends at [1, 0] (no force at the top speed). The force share never rises. The schema rejects other curves.
- `coast`: the rolling resistance with the throttle released, as a deceleration in m/s^2.
- `drag`: the air drag in N per (m/s)^2.

`VehicleBody.controls` gives the driven wheels the engine force from the curve, less the coast and the drag against the motion (`vehicles/driveCurves.ts`). The brakes stop the vehicle. Under 0.3 m/s with the throttle released, a light brake holds it. The body's linear damping (0.05 per second) also slows it. A vehicle tops out where the curve and the resistance meet, between 85 % and 100 % of `maxSpeedKmh`.

The analog throttle and the stick have a response curve: the value to the power 1.6 (throttle) and 1.5 (steering). Full travel and the keys are unchanged.

The ranges below are the gate of `driveCurves.test.ts`. The test runs the same forces on the vehicle's mass at the physics step. The test speed is 40 km/h, or 80 % of the top speed for a vehicle slower than 50 km/h. The coast runs from the test speed down to 5 km/h.

| Type | Test speed | 0 to the test speed | Coast distance |
|---|---|---|---|
| motorbike | 40 km/h | 1.5-3 s | 60-100 m |
| scooter | 40 km/h | 3-5 s | 60-100 m |
| delivery | 40 km/h | 4-6.5 s | 60-100 m |
| rickshaw | 22 km/h | 2-4.5 s | 25-50 m |
| tempo | 36 km/h | 3.5-6.5 s | 55-95 m |
| taxi | 40 km/h | 2.5-4.5 s | 90-130 m |
| police | 40 km/h | 3-5 s | 90-130 m |
| bolero | 40 km/h | 3.5-5.5 s | 90-130 m |
| micro | 40 km/h | 3-5 s | 90-130 m |
| ebus | 40 km/h | 5-8 s | 110-160 m |
| localbus | 40 km/h | 6-9 s | 110-160 m |
| bus | 40 km/h | 6-9.5 s | 110-160 m |
| truck | 40 km/h | 6-9.5 s | 110-160 m |
| tractor | 26 km/h | 3-6 s | 25-50 m |

In the game (Rapier, on the fixture tile): motorbike 2.30 s and 87 m, taxi 3.27 s and 108 m, bus 7.50 s and 134 m. Before the curves these were 1.73 s and 53 m, 2.93 s and 82 m, 4.77 s and 85 m.

## Enter, exit and a crash

- E at a vehicle gives a short paper sound (a flap and a soft knock) and a dip of the body on its springs: down on enter, a little up on exit (`impact.ts`, `doorDipMs`).
- A loss of more than 2 m/s of horizontal speed between two physics steps of the driven vehicle is a crash. Its strength is 0 at 2 m/s and 1 at 15 m/s (`impactStrength`). Normal brakes lose about 0.15 m/s in a step.
- The game emits one impact event for each crash (`ImpactBus`, `window.__ktm.impacts`). The sound plays a card knock at that strength. The camera shake and the haptics can listen to the same event.
- After a crash the body bounces. No second impact counts for 0.4 s.

## Where a vehicle is put down

- A vehicle goes to the nearest road spot where it has room (`activities/roadSpot.ts`, `spotFits`).
- Room means: no wall and no other vehicle under it, and 3 m of road ahead with no wall.
- The check uses all building walls, also the walls that a walker passes through on a street. Props have no collider.
- A link or a saved game keeps its own place when nothing is under the vehicle there.
- The game stands a driven vehicle upright on such a spot after 2 s on its side.
- An upright vehicle is moved only after Forward and Reverse have both failed, each for 1.5 s (`vehicles/stuck.ts`).
- A pedal that another vehicle blocks does not count.
- A move of 1 m starts the wait again. So does each 10 degrees by which the range of headings grows. Only an upright vehicle counts a turn, and a swing to and fro does not widen the range.
- The recovery keeps the heading, or uses the lane that runs the same way. There is no button.
- When the recovery happens again in the same place, the wait is twice as long each time.

## Level of detail (traffic and parked vehicles)

`vehicles/vehicleLod.ts`, driven by `Traffic` from the lens `main.ts` passes in (`eye`: its place and focal length in
pixels). The level is set by the vehicle's length on screen, with overlapping bands so a vehicle on a line does not flicker:

| level | when | drawn | posed |
|---|---|---|---|
| full | longer than 96 px (goes far below 80 px) | body sheet, one card per wheel, driver | wheels, steer, roll |
| far | 2-96 px | body and wheels as they stand, merged into one mesh (same triangles, same sheet), driver: 2 draws | nothing |
| off | shorter than 2 px (drawn again above 3 px) | nothing: the dynamic cull hides the root (`setAway`) | nothing |

A traffic vehicle more than `SHADOW_DISTANCE_M` (150 m, with 10 % slack) from the lens throws no shadow, so the shadow pass
does not draw it again. Without an `eye` every vehicle is drawn in full.

A parked vehicle, or one the player left standing (`Vehicle.detail`, called by `main.ts` each frame with the same lens),
follows the same levels and the same shadow rule; the dynamic cull hides it when off. The vehicle being driven is always
drawn in full. Drawn far, a vehicle with a physics body follows it but its wheels and roll are not posed. Back in full,
they take the body's pose in the same frame, before it is drawn.

Drawn far, traffic or parked, the walk of the scene's matrices steps over the branches only the vehicle in full draws (its
body's cards and its wheels: `VehicleLod.branches`, each given a no-op `updateMatrixWorld`); it walks the root, the far
mesh, `tilt` and the seat with its driver. Back in full the branches are walked again and their matrices worked out afresh
at the next walk. Nothing reads the matrices of these cards while they are hidden: physics, the seat and the camera follow
the body, the root and the seat.

## Tests

- `driveCurves.test.ts`: the torque curve gives the full force at rest and none at the top speed and never rises; each type is in the ranges of "Acceleration and coast"; the motorbike reaches 40 km/h in less than half the time of the bus; the analog response curves.

- `vehicleSpec.test.ts`: the spec is plain data and deterministic; both variants occur; one accent per vehicle; the
  colours come from the palette.
- `vehicleLayout.test.ts`: the seat is on the floor, the dash is at least 0.75 m ahead of the seat, open tubs are
  0.55-0.75 m above the floor, closed boxes lie behind the seat, floors and wheels do not cut into the walls, and the
  motorbike seats its rider on the seat node.
- `seats.test.ts` (player): the seat points stay on the right-hand side and forward for the long vehicles.

Print-level checks (the kit's `cardClips`, the frames) run in the browser harness, not in node.

## Limits

- The wheel cards stand in the YZ plane (spec decision), so from directly behind a car the wheels show as thin strips;
  their print is seen from the side.
- The tempo's single front wheel stands in the open front of its tub (it has no floor there).
- Traffic drivers are the busts of `kurta`, `jeans` and `sari` puppets (see `docs/contracts.md` section 13); the motorbike carries a full seated rider.
