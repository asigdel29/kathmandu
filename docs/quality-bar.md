# Quality bar

This document compares the game with a list of game-quality terms, and it ranks the gaps that a player feels first.

## How to read this document

- Each table row has one term, one status, the place in the code, and a short note.
- The paths are relative to `apps/game/src/` unless the path starts with a different folder.
- `Have`: the code has the item. The row gives the file.
- `Partial`: the code has a part of the item. The note gives the part that is absent.
- `Gap`: the item applies to this game, and the code does not have it.
- `Not for this game`: the item does not apply. The note gives the reason.
- "PR #223" is the open pull request for one draw for each card and the lite picture for phones.
- "PR #265" is the open pull request for the gamepad and the touch controls.
- This document counts the code of PR #223 and PR #265 as present.
- The look is paper: matte printed cards, soft shadows and a long lens. The look is not physically based.
- The game has one player and no game server.

## Game feel

| Term | Status | Where | Note |
|---|---|---|---|
| Coyote time | Have | `player/Character.ts` | A jump starts for 0.1 s after the walker leaves an edge without a jump (`COYOTE_TIME_S`). |
| Jump buffering | Have | `player/Character.ts` | The walker keeps a jump press for 0.12 s and uses it in the landing step (`JUMP_BUFFER_S`). |
| Input buffering | Partial | `input/Input.ts` | `carry` and `endFrame(keepPresses)` keep a press until a reader takes it. A timed buffer is absent. |
| Hitstop | Not for this game | none | The game has no combat. A crash is in the scope of feedback layering. |
| Impact frame | Not for this game | none | The game has no combat. |
| Screen shake / trauma | Partial | `camera/FollowCamera.ts` | `addTrauma` shakes the chase camera (trauma squared, at most 0.25 m and 1.2 deg, gone in 0.5 s, seeded noise). Reduced motion and `?shake=0` remove it. The crash impact event (#362) does not feed it yet. |
| Camera lead / look-ahead | Have | `camera/FollowCamera.ts` | In a ride the look-at point settles ahead along the velocity (`leadDistance`). Reduced motion and `?camlead=0` remove the lead. |
| Camera damping / smoothing | Have | `camera/FollowCamera.ts` | A critically damped spring follows the player. The input of the player is not damped. |
| Acceleration curves | Partial | `vehicles/VehicleBody.ts` | Each vehicle has its own force and mass. The force is constant up to the top speed. |
| Deceleration / friction curves | Partial | `vehicles/VehicleBody.ts`, `player/Character.ts` | The coast brake is 3 % for all vehicles. The walk has one exponential rate. |
| Air control | Have | `player/Character.ts` | The player steers in the air as on the ground. |
| Variable jump height | Have | `player/Character.ts` | A released key limits the upward speed to 3 m/s (`JUMP_RELEASE_SPEED`). A tap is a short hop. |
| Apex hang / gravity modulation | Gap | `player/Character.ts` | The gravity is constant. |
| Fast fall | Gap | `player/Character.ts` | The gravity is constant. |
| Corner correction | Partial | `physics/walker.ts` | The walker slides along a wall on one axis. A push round a corner is absent. |
| Ledge forgiveness | Have | `physics/walker.ts`, `player/Character.ts` | The walker walks down a drop of 0.4 m. Coyote time permits a late jump from an edge. |
| Step-up / step offset | Have | `physics/walker.ts` | The walker climbs a step of 0.45 m when a landing is behind it. |
| Slope handling | Have | `physics/walker.ts` | The walker climbs 50 degrees. The speed does not change with the slope. |
| Animation cancelling | Not for this game | none | No action locks the player. Enter and exit are instant. |
| Animation principles (anticipation, follow-through, overshoot) | Partial | `paper/buildings/rise.ts`, `player/Character.ts` | The rise has overshoot and a quiver. Jump, enter and exit have no anticipation. |
| Squash and stretch | Not for this game | none | A paper card does not stretch. The paper specification says that nothing scales. |
| Easing curves | Have | `ui/motion.ts`, `ui/paperUi.css` | A test holds the stylesheet to the motion contract. |
| Root motion | Not for this game | `paper/gait.ts` | The reverse applies: the distance walked moves the limbs. |
| Motion matching | Not for this game | none | The figures are hinged cards, not captured motion. |
| Inverse kinematics / foot planting | Partial | `paper/gait.ts` | A gait by distance keeps a planted foot still. A leg solve on steps is absent. |
| Procedural animation | Have | `paper/gait.ts`, `paper/puppet.ts` | All limb angles are functions of the distance walked. |
| Ragdoll / active ragdoll | Not for this game | none | No figure falls. The people wait for moving vehicles. |
| Juice | Partial | `paper/buildings/rise.ts`, `audio/paperSfx.ts` | The world rises with a spring and a flap sound. The actions of the player get little. |
| Feedback layering (sound + visual + haptic) | Partial | `main.ts` (`enter`, `exit`), `input/haptics.ts` | Enter, exit and a crash have no sound and no motion. They have a haptic pulse. |
| Haptics / rumble | Have | `input/haptics.ts` | A crash, a landing, enter and exit, and a fare paid give a pulse: a gamepad rumble, or `navigator.vibrate` on a phone. |
| Adaptive triggers | Not for this game | none | The Gamepad API of the browser has no trigger force control. |
| Aim assist / magnetism | Partial | `main.ts` (`nearestWithin`), `camera/streetSnap.ts` | E takes the nearest vehicle in 3 m. A start in Walk snaps to a street. |
| Input dead zones / response curves | Partial | `input/padMap.ts` (PR #265) | The sticks have a round dead zone of 0.18. The response is linear. |
| Turn rate / sensitivity curves | Partial | `vehicles/driveMath.ts`, `camera/FollowCamera.ts` | The steering lock fades with speed. The look sensitivity is a constant with no setting. |
| Readability / telegraphing | Partial | `activities/taxiRun.ts`, `missions/Markers.ts` | Passengers wave and markers show targets. Traffic shows no brake sign and no turn sign. |
| Weight / heft | Partial | `vehicles/Vehicle.ts`, `vehicles/VehicleBody.ts` | Mass, suspension, body roll and bike lean exist. A crash has no weight. |
| Momentum preservation | Partial | `main.ts` (`exit`), `player/Character.ts` | A jump keeps the ground speed. An exit from a moving vehicle sets the speed to zero. |

## Fun and motivation

| Term | Status | Where | Note |
|---|---|---|---|
| Core loop | Have | `modes/modes.ts`, `activities/ActivitySystem.ts` | Look at the map, walk or ride to a place, do a job or find a landmark. |
| Meta loop | Partial | `explore/landmarks.ts`, `state/Save.ts` | The save keeps the landmarks visited. Fares and ratings stop with the page. |
| Flow | Partial | `missions/fsm.ts`, `activities/momoRun.ts` | Timed missions and the momo heat give pressure. The pressure does not grow. |
| Emergence | Have | `traffic/idm.ts`, `people/steer.ts`, `activities/rush.ts` | Traffic, people, weather and the clock act on each other. |
| Systemic design | Have | `weather/mapping.ts`, `fly/thermals.ts` | Wind, sun and slope make the lift of the glider. Weather changes light, sway and haze. |
| Affordance | Partial | `vehicles/Garage.ts`, `ui/ModeBar.ts` | The mode bar shows the ways to move. A parked vehicle does not show that it opens. |
| Signifiers | Partial | `missions/Markers.ts`, `activities/taxiRun.ts` | Marigold pins and waving passengers exist. A sign on a vehicle in reach is absent. |
| Discoverability / secrets | Partial | `weather/tihar.ts`, `fly/Pigeons.ts` | Tihar lights come on their dates and pigeons scatter. Hidden places are absent. |
| Variable reward | Partial | `activities/momo.ts`, `activities/rideshare.ts` | Tips and star ratings change with play. They buy nothing. |
| Intrinsic vs extrinsic motivation | Have | `explore/tour.ts`, `explore/photo.ts` | The game leans on the place itself: the tour, the photo and the free ride. |
| Mastery curve | Partial | `fly/flight.ts`, `sail/rowing.ts` | The glider and the boat reward practice. No measure shows the progress. |
| Difficulty curve / pacing | Gap | `missions/catalog.ts` | The 10 missions have no order by difficulty. |
| Rubber-banding (difficulty) | Not for this game | none | The game has no opponent. |
| Risk vs reward | Partial | `activities/taxiRun.ts` | The haggle offers the meter or a fixed price. Speed has no risk. |
| Meaningful choice | Partial | `ui/DrivePicker.ts`, `activities/taxiRun.ts` | The player picks the vehicle, the job and the fare. The choices change little later. |
| Player agency | Have | `modes/modes.ts` | The player goes anywhere at once: on foot, on wheels, on water or in the air. |
| Player expression | Partial | `explore/photo.ts`, `explore/link.ts` | Photo mode and the shared link exist. The player cannot change the figure or a vehicle. |
| Sandbox / toybox | Have | `activities/types.ts` (`free`) | Free drive, 14 vehicle types, boats, a glider and a pigeon. |
| Environmental storytelling | Have | `paper/signage/Signage.ts`, `paper/props/scene.ts` | Shop boards, prayer flags, vendor carts and rubbish piles tell the street. |
| Ambient life | Have | `people/Pedestrians.ts`, `traffic/Traffic.ts`, `paper/life.ts` | People, traffic, pigeons, kites and animals. |
| Points of interest density | Partial | `world/tiles/`, `world/heroes/` | 142 of 1,419 content tiles are curated. Issues #208 and #209 track the rest. |
| Weenies / landmarks | Have | `world/HeroLoader.ts`, `sky/Peaks.ts` | Landmark models and the tagged peaks show above the roofs. |
| Golden path | Gap | `main.ts` | The first visit starts in the map view with no first aim. |
| Breadcrumbing | Partial | `map/waypoint.ts`, `ui/Hud.ts` | A tag shows the bearing and the distance. A route along the roads is absent. |
| Onboarding / FTUE | Have | `ui/firstSteps.ts` | Three steps show the control of the active device on a first visit. A playtest is open (#360). |
| Teach by doing | Have | `ui/firstSteps.ts` | Each first-run step completes when the player does the action. |
| Diegetic UI | Have | `ui/mapPaper.ts`, `ui/paperEdge.ts`, `missions/Markers.ts` | The HUD is paper tags, and the markers stand in the world. |
| Social presence | Not for this game | `explore/link.ts` | The game has one player. A shared link and the live aircraft are the nearest items. |
| Collections / completionism | Have | `explore/landmarks.ts`, `ui/ExploreUi.ts` | The Landmarks card stamps each visited landmark and shows the count. |
| Daily rhythm / day-night routines | Have | `world/Clock.ts`, `activities/rush.ts`, `audio/bhupali.ts` | Rush hours, street lamps and a slower night score follow the clock. |
| Photo mode | Have | `explore/photo.ts` | A 1920x1080 frame with a printed credit strip. |
| Replayability | Partial | `activities/rng.ts`, `weather/poller.ts` | Live weather, live time and seeded jobs change each visit. Long aims are absent. |

## Responsiveness

| Term | Status | Where | Note |
|---|---|---|---|
| Perceived latency | Have | `perf/latency.ts`, `apps/game/perf/budgets.json` | CI holds the input handler time and the first frame time to limits. |
| Optimistic UI | Have | `input/Input.ts` (`carry`), `main.ts` (`enterWhenReady`) | A key press before a part loads is kept and applied. |
| Graceful degradation | Have | `weather/poller.ts`, `world/TileLoader.ts` (`optional`), `main.ts` (`saveStorage`) | No weather, a missing tile file or blocked storage does not stop the game. |
| Progressive enhancement | Have | `late/uiKit.ts`, `render/quality.ts` (PR #223), `render/lowLatency.ts` | Parts load after the first frame. A phone draws the lite picture. |
| Skeleton screens / placeholders | Have | `world/FarField.ts`, `world/lod1.ts` | The valley overview shows the roofs, the roads and the relief until the tile arrives. |
| Instant feedback | Have | `ui/motion.ts` | A key press opens a card in 0 ms. |
| Debounce / throttle | Have | `main.ts` (`MINIMAP_INTERVAL_S`, `RING_SETTLE_MS`), `audio/paperSfx.ts` | The minimap, the ring level and the flap sounds have rate limits. |
| Prefetching | Have | `world/HeroLoader.ts` (`prefetch`), `physics/PhysicsHost.ts` (`preload`), `apps/game/build/bootHints.ts` | The physics code loads when the player walks near a vehicle. |
| Loading masking | Have | `boot/screen.ts`, `paper/buildings/rise.ts`, `camera/Director.ts` | A loading bar, the rise of the buildings and a camera move cover the loads. |

## Interface

| Term | Status | Where | Note |
|---|---|---|---|
| Progressive disclosure | Have | `ui/ModePickers.ts`, `ui/Layers.ts` | A picker opens for one mode only. The HUD shows what the mode needs. |
| Information scent | Partial | `ui/Hud.ts`, `ui/ModeBar.ts` | Buttons have labels and titles. Many actions have a key only and no visible control. |
| Visual hierarchy | Have | `ui/paperUi.css` | Devanagari is large, Latin is small, and marigold marks the mission. |
| Gestalt principles | Have | `ui/paperUi.css`, `ui/narrowHud.css` (PR #265) | Related controls share one card. The phone HUD stacks in rows. |
| Fitts's law | Have | `input/touchControls.css` (PR #265), `ui/paperUi.css` | Touch buttons are 48 px and 72 px. HUD buttons are 44 px or more. |
| Hick's law | Partial | `ui/DrivePicker.ts`, `ui/controls.ts` | The Drive picker shows 14 vehicles and 5 activities at one time. |
| Recognition over recall | Partial | `ui/controls.ts`, `input/Input.ts` | G, B, T, J, N and V need recall. A prompt for the action in reach is absent. |
| Consistency / standards | Have | `ui/motion.ts`, `ui/Cards.ts` | All cards use one motion contract, and a test checks it. |
| Mental model | Have | `docs/paper-spec.md` | One model: a paper pop-up page that rises as the player moves. |
| Wayfinding | Have | `ui/RoadNames.ts`, `ui/places.ts`, `sky/Peaks.ts` | Road names, the place tag and the peak tags name what is in view. |
| Minimap / compass | Have | `map/Minimap.ts`, `ui/CameraUi.ts` | A minimap and a compass button. |
| Waypoints / markers | Have | `map/waypoint.ts`, `missions/Markers.ts` | The map sets a waypoint. Missions and jobs put pins in the world. |
| Contextual prompts | Partial | `input/TouchControls.ts` (PR #265), `main.ts` (`say`) | Touch shows Enter or Exit in context. Keyboard and gamepad get no prompt near a vehicle. |
| Focus states / controller navigation | Partial | `ui/paperUi.css` (`:focus-visible`), `input/Gamepads.ts` (PR #265) | Focus has an outline. The gamepad cannot move the selection in a card. |
| Readable text at distance | Partial | `ui/RoadNames.ts`, `ui/paperUi.css` | Names stay upright on the HUD. Latin labels of 11 px to 12 px are small on a phone. |
| Safe area / overscan | Have | `ui/narrowHud.css` (PR #265), `apps/game/index.html` | The edge cards respect the safe-area insets. |
| Accessibility (remapping, subtitles, colour-blind modes, motion comfort) | Partial | `ui/Cards.ts` (`reducedMotion`), `ui/paperUi.css` | Reduced motion works for the interface. Remapping, text size and a palette check are absent. The game has no speech. |
| Localization | Partial | `ui/places.ts`, `activities/types.ts` (`labelNe`) | Places and modes have two scripts. All other interface text is English in the code. |

## Responsiveness and multiplayer

| Term | Status | Where | Note |
|---|---|---|---|
| Client-side prediction | Not for this game | none | No game server. The simulation runs in the browser. |
| Server reconciliation | Not for this game | none | No game server. |
| Rubber-banding (network) | Not for this game | `air/deadReckoning.ts` | No network play. A new aircraft fix blends in during 4 s, so a plane does not jump. |
| Entity interpolation | Have | `air/deadReckoning.ts` | The live aircraft blend from the old track to a new fix. |
| Extrapolation / dead reckoning | Have | `air/deadReckoning.ts`, `air/LiveFlights.ts` | A plane flies at constant velocity from its last fix. |
| Lag compensation / rewind | Not for this game | none | No network play. |
| Rollback netcode | Not for this game | none | No network play. |
| Authoritative server | Not for this game | none | No game server. |
| Tick rate | Not for this game | `main.ts` (`STEP`) | No server tick. The local simulation steps at 60 Hz. |
| Snapshot compression / delta encoding | Not for this game | none | No network state. |
| Interest management / relevancy | Not for this game | `world/TileStreamer.ts` | No network state. Traffic and people exist near the focus only. |
| Jitter buffer | Not for this game | none | No stream of state. The aircraft feed polls each 8 s to 45 s. |
| Clock synchronization | Not for this game | `world/kathmanduTime.ts` | No server clock. The live time comes from the clock of the device. |
| Input-to-photon latency | Partial | `perf/latency.ts`, `render/lowLatency.ts` | The harness times the event to the state. The time to the display is not measured. |
| Bandwidth budget | Have | `apps/game/perf/budgets.json` (`bytesBeforeFirstFrameKb`) | CI limits the bytes before the first frame. |
| Cheat resistance | Not for this game | none | One player and a local save. No score leaves the device. |

## Systems correctness

| Term | Status | Where | Note |
|---|---|---|---|
| Liveness | Partial | `boot/progress.ts`, `main.ts` (`settleAndHandOff`) | The loading bar moves forward only. A lost drawing context has no recovery. |
| Deadlock freedom | Have | `traffic/Traffic.ts` (`YIELD_PATIENCE_S`) | A vehicle that yields too long goes, which breaks a standoff. |
| Livelock | Have | `people/steer.ts` | Walkers that meet step to the left, so a pair does not dance. |
| Starvation | Partial | `world/TileStreamer.ts`, `paper/prints/service.ts` | Near tiles load first. No test shows that a far job always completes. |
| Race conditions | Have | `world/TileStreamer.ts`, `world/TileStreamer.test.ts` | Tests release pending loads out of order and check the result. |
| Linearizability | Not for this game | none | One thread owns the game state. |
| Serializability | Not for this game | none | No transactions. |
| Eventual consistency | Not for this game | `state/Save.ts` | No replicas. Two tabs write one save, and the last write wins. |
| Idempotency | Have | `explore/landmarks.ts` (`mark`), `state/Save.ts` | A second visit does not count again. A repeated save writes the same entry. |
| Atomicity | Have | `state/Save.ts` | The save is one `setItem` of one JSON value. |
| Determinism | Have | `activities/rng.ts`, `audio/bhupali.ts`, `main.ts` (capture hook) | Seeded random numbers and a fixed clock repeat a capture. |
| Fixed timestep | Have | `vehicles/Garage.ts` (`fixedSteps`), `main.ts` | Physics and the walker step at 1/60 s with a step limit. |
| Floating-point determinism | Not for this game | none | No replay and no lockstep between machines. |
| Large-world coordinates / origin rebasing | Partial | `world/TileLoader.ts` | Tiles sit at world metres, tens of kilometres from the origin. Rebasing is absent. |
| Invariants | Have | `packages/schema/`, `packages/pipeline/` (`validate-all`) | Schemas check each tile file. The pipeline checks the seams between tiles. |
| Vacuously true | Partial | `.github/workflows/ci.yml` (`tiles`) | Without `WORLD_BASE_URL` the tile job skips the build and stays green with a warning. |
| Fuzzing | Gap | none | No test gives random bytes to the save reader or the tile reader. |
| Property-based testing | Partial | `traffic/Traffic.test.ts`, `people/steer.test.ts` | Some tests run 1,000 seeded steps. No library makes or shrinks cases. |
| Golden / snapshot tests | Partial | `tools/look/gates.ts`, `tools/look/pins.json` | The look gate measures frames against ranges. It does not compare pixels with a stored frame. |
| Regression gates | Have | `.github/workflows/ci.yml` | CI runs types, unit tests, end-to-end tests, performance limits and the look gate. |

## Performance

| Term | Status | Where | Note |
|---|---|---|---|
| Frame budget | Have | `apps/game/perf/budgets.json` | Targets and limits exist for the desktop profile and the phone profile. |
| Frame pacing | Partial | `render/dynamicResolution.ts`, `render/drawGate.ts` | The resolution follows the median frame time. A held world stops the draws. No pacing limiter exists. |
| Percentile frame times | Have | `apps/game/perf/latencyStats.ts` | The harness reports p50, p95 and p99. |
| Hitches / stutter | Partial | `apps/game/perf/budgets.json` (`worstFrameMs`, `longTasks`) | CI counts long tasks. Issue #210 tracks the frames that are too long. |
| CPU-bound vs GPU-bound | Partial | `perf/latency.ts`, `apps/game/perf/cpuTop.ts` | The harness times the main thread. It does not time the GPU of a phone. |
| Bandwidth-bound / fill-rate-bound | Partial | `render/dynamicResolution.ts` | The game draws fewer pixels when frames are slow. It does not measure the fill rate. |
| Draw calls | Have | `paper/flatten.ts` (PR #223), `apps/game/perf/budgets.json` (`drawsPerFrame`) | One draw for each card of a vehicle, a figure and a landmark. |
| State changes | Have | `paper/flatten.ts` (PR #223), `paper/props/bake.ts` | The cards of one construction share one material and one sheet. |
| Instancing / batching | Have | `world/PropsRenderer.ts`, `people/PuppetBatch.ts` | Street props and the crowd use instanced draws. |
| GPU-driven rendering | Not for this game | none | WebGL 2 has no compute stage. |
| Indirect draws | Not for this game | none | WebGL 2 has no indirect draw. |
| LOD | Have | `world/lod1.ts`, `world/rings.ts` | The outer ring loads a lighter variant of each tile. |
| HLOD | Have | `world/FarField.ts` | Past the tile rings, one picture of the valley on a coarse terrain. |
| Impostors | Have | `world/FarField.ts` | Far buildings are printed roofs in the valley overview. |
| Culling (frustum, occlusion, distance, small-object) | Partial | `render/dynamicCull.ts`, `render/groupCull.ts`, `world/FarGate.ts` | Frustum culls and distance culls exist. Occlusion culls and small-object culls are absent. |
| Hierarchical Z-buffer | Not for this game | none | WebGL 2 cannot do this at a useful cost. The lens looks down, so little is hidden. |
| Streaming | Have | `world/TileStreamer.ts` | Tiles load in rings round the focus. On the ground they fold away behind it; the free camera keeps some that it left. |
| Asset compression | Partial | `world/tileGltf.ts` | The tile models use meshopt. The prints are drawn at run time, so no texture format applies. |
| Shader precompilation / pipeline cache | Have | `render/programWarm.ts` | Programs link behind the loading screen. |
| Shader permutations | Have | `paper/lib/paperkit-3d.js` (`customProgramCacheKey`) | The paper materials share a small set of programs. |
| Register pressure / occupancy | Not for this game | none | The browser hides this level of the GPU. |
| Async compute | Not for this game | none | WebGL 2 has no compute stage. |
| Time slicing / amortization | Have | `main.ts` (`idleGap`), `world/HeroLoader.ts` (PR #223) | Late parts load in idle gaps. A landmark makes one sheet in each frame. |
| Job system / multithreading | Have | `world/tileWork.ts`, `paper/prints/service.ts`, `paper/page/masks.ts` | Background threads read tiles, draw prints and make masks. |
| Data-oriented design / cache locality | Partial | `people/PuppetBatch.ts`, `sail/waterField.ts` | The crowd and the water grid use flat arrays. Traffic uses objects. |
| Memory pools / allocation-free frames | Partial | `perf/latency.ts`, `ui/RoadNames.ts` | Timing buffers and name tags are pooled. `tick` in `main.ts` makes new arrays each frame. |
| Dynamic resolution / upscaling | Have | `render/dynamicResolution.ts` | Three levels with a median window and a probe to step up. |
| Variable rate shading | Not for this game | none | WebGL 2 does not have it. |
| Profiling / GPU timers | Partial | `perf/latency.ts`, `apps/game/perf/perf.ts` | The main thread has lap timers. GPU timer queries are absent. |
| Overdraw | Partial | `paper/lib/paperkit-3d.js` (`alphaTest`) | Cut-outs write depth, so little blends. No measurement of overdraw exists. |
| Thermal throttling | Partial | `render/dynamicResolution.ts` | The resolution drops when a hot phone slows. No test runs long on a real phone. |

## Light

| Term | Status | Where | Note |
|---|---|---|---|
| PBR | Not for this game | none | The paper look is matte and art-directed. |
| Linear colour space | Have | `paper/lib/paperkit-3d.js` (`PaperPost`) | The scene target is linear half float. The grade converts to sRGB. |
| HDR rendering | Have | `paper/lib/paperkit-3d.js` (`PaperPost`) | Lit panes above 1 become discs in the lens blur. |
| Global illumination | Not for this game | `paper/lib/paperkit-3d.js` (`paperLights`) | A fill light, a hemisphere light and a shadow leak colour take its place. |
| Multi-bounce GI | Not for this game | none | The paper look is not physically based. |
| Path tracing | Not for this game | none | The paper look is not physically based. WebGL 2 cannot do it in real time. |
| Ray tracing | Not for this game | none | WebGL 2 has no ray stage. |
| BVH / BLAS / TLAS | Not for this game | none | No ray tracing. |
| Radiance / irradiance cache | Not for this game | none | No global illumination. |
| DDGI | Not for this game | none | No global illumination. |
| Surfels | Not for this game | none | No global illumination. |
| Voxel GI | Not for this game | none | No global illumination. |
| SSGI | Not for this game | none | No global illumination. |
| ReSTIR | Not for this game | none | No ray tracing. |
| Importance sampling | Not for this game | none | No sampled light transport. |
| Next-event estimation | Not for this game | none | No path tracing. |
| Russian roulette | Not for this game | none | No path tracing. |
| Light probes / reflection probes | Not for this game | none | Matte paper has no reflections. The hemisphere light gives the ambient light. |
| IBL | Not for this game | none | Matte paper has no reflections. |
| Area lights | Not for this game | `paper/look.ts` | The soft shadow gives the key light a size. No area light exists. |
| Photometric lights / IES | Not for this game | none | The moods set the light by eye. |
| Light clustering / tiled lighting | Not for this game | `world/StreetLights.ts` | Street lamps are printed pools near the focus, not lights. |
| Emissive surfaces | Have | `paper/glow.ts`, `paper/buildings/material.ts` | Windows, headlights and tail lamps glow with the mood. |
| Caustics | Not for this game | none | The water is a print. |
| Physically based sun and sky intensity | Not for this game | `world/sun.ts`, `paper/moods.ts` | The sun position is real. The intensity comes from four art-directed moods. |

## Shadows and darkness

| Term | Status | Where | Note |
|---|---|---|---|
| Shadow maps | Have | `paper/look.ts` | One 4096 px map for the key light. The lite picture uses 2048 px (PR #223). |
| Cascaded shadow maps | Partial | `paper/look.ts` (`SHADOW_EXTENT_MAX_M`) | One box grows from 42 m to 320 m with the camera distance. Cascades are absent. |
| Virtual shadow maps | Not for this game | none | WebGL 2 cannot do this. |
| Ray-traced shadows | Not for this game | none | WebGL 2 has no ray stage. |
| PCF / PCSS soft shadows | Have | `paper/look.ts` (`scaleSoftShadowByRadius`), `paper/lib/paperkit-3d.js` | Contact-hardening shadows keep the same edge width in metres. |
| Contact shadows | Have | `paper/lib/paperkit-3d.js` (`ao`, `contact`) | Screen-space contact occlusion and a printed contact shade on each card. |
| Shadow bias / acne / peter-panning | Have | `paper/look.ts` | Bias, normal bias and a snap to whole shadow texels. |
| Ambient occlusion | Have | `paper/lib/paperkit-3d.js` (`PaperPost`) | Screen-space occlusion with the shadow colour of the world. |
| Specular occlusion | Not for this game | none | Matte paper has no specular light. |
| Bent normals | Not for this game | none | No ambient probe to bend toward. |
| Capsule shadows | Not for this game | `paper/life.ts` | Figures cast shadow-map shadows. The pigeons have a soft printed shadow. |

## Materials and surfaces

| Term | Status | Where | Note |
|---|---|---|---|
| BRDF | Not for this game | `paper/lib/paperkit-3d.js` (`paperMaterial`) | One matte Lambert model with a soft terminator. |
| GGX | Not for this game | none | Matte paper has no specular lobe. |
| Multi-scatter | Not for this game | none | Matte paper has no specular lobe. |
| Clear coat | Not for this game | none | No surface is glossy. |
| Sheen | Not for this game | none | The paper tooth is a normal map. |
| Anisotropy | Not for this game | none | No specular lobe. |
| Subsurface scattering | Not for this game | none | The back-lit term of the paper material takes its place. |
| Translucency / transmission | Have | `paper/lib/paperkit-3d.js` (`paperMaterial`) | A card lit from behind lets light through. |
| Thin-film | Not for this game | none | No specular light. |
| Fresnel | Not for this game | none | No specular light. |
| Roughness / metalness | Not for this game | none | Gilt and metal are printed colours. |
| Normal mapping | Have | `paper/lib/paperkit-3d.js` (`paperTextures`) | A paper tooth normal map on each card. |
| Parallax occlusion mapping | Not for this game | none | Depth comes from real card layers. |
| Displacement / tessellation | Have | `paper/page/contour.ts`, `paper/page/relief.ts` | Hills are real stepped card layers. |
| Detail maps | Have | `paper/stock.ts`, `paper/page/pageMaterial.ts` | A fibre map multiplies each print. |
| Triplanar mapping | Not for this game | none | Each card has its own flat print. |
| Texture bombing / anti-tiling | Partial | `paper/page/pageMaterial.ts` | The page adds world-space noise and washes. The fibre sheet repeats. |
| Decals | Have | `world/roadMarkings.ts`, `paper/props/scene.ts` (`puddle`) | Road markings and puddles lie on the page. |
| Weathering / wear masks | Have | `paper/buildings/prints.ts` | Prints carry rust, stains and patched sheets. |
| Wetness / puddles | Partial | `paper/props/scene.ts`, `paper/weatherPaper.ts` | Puddle props exist. The page does not change in rain. |
| Snow / dust accumulation | Not for this game | `weather/mapping.ts` | The valley floor gets no snow. Dust shows as haze from the air quality. |
| Texel density | Have | `paper/puppet.ts`, `paper/landmarks/prints.ts` | Each print has a set number of pixels for each metre. |
| Virtual texturing | Not for this game | none | WebGL 2 cannot do this at a useful cost. |
| Scanned materials | Not for this game | none | All surfaces are drawn prints. |
| Material layering | Have | `paper/page/cover.ts` | The page blends land covers by weight textures. |

## Reflections

| Term | Status | Where | Note |
|---|---|---|---|
| SSR | Not for this game | none | Matte paper and printed water do not reflect. |
| Ray-traced reflections | Not for this game | none | Matte paper and printed water do not reflect. |
| Planar reflections | Not for this game | none | The water is a print on the page. |
| Reflection probes | Not for this game | none | Matte paper does not reflect. |
| Glossy reflections | Not for this game | none | Matte paper does not reflect. |
| Hybrid reflections | Not for this game | none | Matte paper does not reflect. |

## Sky, air and water

| Term | Status | Where | Note |
|---|---|---|---|
| Physically based sky | Not for this game | `sky/Backdrop.ts`, `sky/skyMoods.ts` | The sky is a printed gradient. The sun and the moon stand at their real positions. |
| Aerial perspective | Have | `paper/look.ts`, `weather/mapping.ts` (`adjustHaze`) | The lens fades far ground toward a haze colour. The live air quality changes it. |
| Volumetric fog | Not for this game | `paper/weatherPaper.ts` | Mist is layered paper sails between the rows. |
| God rays | Not for this game | none | The paper look has no light shafts. |
| Volumetric clouds | Not for this game | `sky/clouds.ts` | Clouds are cut-paper cards. |
| Participating media | Not for this game | none | The paper look has no lit volume. |
| Height fog | Not for this game | `sky/Backdrop.ts` | The sky has a printed haze band. |
| Rain | Have | `paper/weatherPaper.ts` | Thin tissue strokes fall round the focus when the live weather is wet. |
| FFT ocean | Not for this game | none | The valley has rivers and ponds, and they are prints. |
| Foam | Not for this game | none | Flat printed water has no waves. |
| Shoreline wetness | Partial | `paper/page/pageMaterial.ts`, `paper/page/tilePage.ts` | River banks print as stepped layers with a lip. A wet edge is absent. |
| Underwater scattering | Not for this game | none | The camera does not go under water. |
| Refraction | Not for this game | none | The water is opaque print. |

## Camera

| Term | Status | Where | Note |
|---|---|---|---|
| Tone mapping | Have | `paper/lib/paperkit-3d.js` (grade pass) | ACES in the grade pass. |
| Exposure / eye adaptation | Partial | `paper/moods.ts`, `paper/look.ts` | The mood and the weather set the exposure. No metering of the frame exists. |
| Colour grading / LUT | Have | `paper/moods.ts` (`LENS_DAY`) | Saturation, contrast, shadow tint and green control by mood. No LUT file. |
| White balance | Have | `paper/moods.ts` (`tint`) | A tint for each mood. |
| Physical camera | Not for this game | `camera/FollowCamera.ts` | The lens is art-directed: 28 degrees, with blur in pixels. |
| Depth of field / bokeh | Have | `paper/lib/paperkit-3d.js` (`dof`), `paper/look.ts` (`setLens`) | A tilt-shift band on the player. The map view is sharp. |
| Motion blur | Not for this game | none | The diorama reads as stop motion. |
| Bloom / glare | Partial | `paper/lib/paperkit-3d.js` (`highlightBoost`) | Bright panes grow in the lens blur. A bloom pass is absent. |
| Lens flare | Not for this game | none | The sun is a paper disc. |
| Chromatic aberration | Not for this game | `paper/moods.ts` (`chroma: 0`) | The paper specification bans colour fringes. |
| Vignetting | Have | `paper/moods.ts` (`vignette`) | 0.06 by day and 0.12 at night. |
| Film grain | Not for this game | `paper/moods.ts` (`grain: 0`) | The fibre on the surfaces carries the texture. The lens adds no grain. |
| Lens distortion | Not for this game | none | Straight card edges must stay straight. |
| Halation | Not for this game | none | The paper look has no film stock. |

## Image stability

| Term | Status | Where | Note |
|---|---|---|---|
| TAA | Not for this game | none | No temporal pass. Multisampling does the work. |
| TAAU | Not for this game | none | No temporal pass. |
| MSAA / FXAA / SMAA | Have | `paper/lib/paperkit-3d.js` (`rtScene`), `render/quality.ts` (PR #223) | 4x multisampling, 2x in the lite picture. |
| Ghosting | Not for this game | none | No temporal pass. |
| Disocclusion | Not for this game | none | No temporal pass. |
| Motion vectors | Not for this game | none | No temporal pass and no motion blur. |
| Denoising | Not for this game | none | No sampled light transport. |
| Specular aliasing | Not for this game | none | No specular light. |
| Mip mapping | Have | `paper/buildings/atlas.ts`, `paper/page/tilePage.ts` | Prints and masks have mip levels. |
| Anisotropic filtering | Have | `paper/buildings/atlas.ts`, `paper/props/bake.ts` | Up to 8x on prints. |
| Temporal stability / flicker | Partial | `paper/look.ts` (texel snap), `render/dynamicResolution.ts` | Shadow edges do not crawl. No automatic check finds flicker between frames. |
| Blue noise / dithering | Partial | `paper/lib/paperkit-3d.js` | The lens blur uses a white-noise hash. Blue noise is absent. |

## Geometry and detail

| Term | Status | Where | Note |
|---|---|---|---|
| Virtualized geometry | Not for this game | none | WebGL 2 cannot do this. |
| Mesh shaders | Not for this game | none | WebGL 2 has no mesh shaders. |
| Alpha to coverage | Gap | `paper/lib/paperkit-3d.js` (`imageCard`), `paper/landmarks/site.ts` | Cut-out cards use an alpha test in a multisampled target. Alpha to coverage is not set. |
| Alpha testing vs blending | Have | `paper/lib/paperkit-3d.js`, `paper/life.ts` | Cut-outs use the alpha test. Only the pigeon shadow blends. |
| OIT | Not for this game | none | Almost nothing blends. |
| Hair and fur | Not for this game | none | Hair is a printed card. |
| Cloth simulation | Not for this game | `paper/props/sway.ts` | Flags and laundry bend in the vertex shader. |
| Skinning / blend shapes | Not for this game | `paper/puppet.ts` | Figures are rigid cards on hinges. |
| Silhouette detail | Have | `paper/lib/paperkit-3d.js` (`makeCard`, `edgeLine`) | Each card is cut to its outline. The lens adds a thin depth line. |
| Bevelled edges / edge wear | Have | `paper/lib/paperkit-3d.js` (`P.rim`) | Each card has thickness and a printed cut edge with a pale lip. |

## Nature

| Term | Status | Where | Note |
|---|---|---|---|
| Foliage translucency | Have | `paper/lib/paperkit-3d.js` (`paperMaterial`), `paper/props/trees.ts` | Tree cards use the back-lit paper material. |
| Wind animation | Have | `paper/props/sway.ts`, `weather/wind.ts` | The live wind scales the sway. |
| Grass blades | Not for this game | `paper/page/pageMaterial.ts` | Grass is a print on the page. |
| Procedural scattering | Have | `world/propsPlanner.ts`, `world/propPlacement.ts` | Seeded placement of trees and street props. |
| Biome rules | Have | `world/FarField.ts`, `paper/page/cover.ts` | Land cover and the zone of a tile set the print and the props. |
| Tree growth models | Not for this game | `paper/props/trees.ts` | Trees are seeded printed crowns. |
| Leaf litter | Not for this game | `paper/page/pageMaterial.ts` | The page prints quiet marks and pebbles in drifts. |
| Terrain blending | Have | `paper/page/cover.ts`, `paper/page/pageMaterial.ts` | Cover weights blend the washes. Edges stay sharp by design. |
| Erosion / hydrology | Not for this game | `sail/waterField.ts` | The terrain is the real elevation data. Rivers have a flow direction. |

## Audio

| Term | Status | Where | Note |
|---|---|---|---|
| Spatial audio / HRTF | Partial | `audio/paperSfx.ts` (`panFor`, `distanceGain`) | Stereo pan and a distance law. HRTF is absent. |
| Occlusion | Gap | `audio/paperSfx.ts` | A bell behind a building sounds the same as a bell in view. |
| Reverb zones | Partial | `audio/felt.ts` | The piano has one hall. A courtyard and a street sound the same. |
| Doppler | Not for this game | none | Traffic makes no sound, so nothing passes the listener. |
| Ambience beds | Not for this game | `docs/runbooks/sound.md` | The sound rule says that nothing is constant. |
| Randomized variation | Have | `audio/paperSfx.ts`, `audio/life.ts` | Each flap, step and bell has its own seed. |
| Audio LOD | Have | `audio/paperSfx.ts` | A gesture past 2.4 times the falloff distance is dropped. |
| Adaptive music | Have | `audio/bhupali.ts` | The score is slower, quieter and thinner at night. |
| Sound priority / voice limiting | Have | `audio/paperSfx.ts` (flap planner) | One flap for each step at most, and no flap in 0.6 s of the last. |

## Production and quality

| Term | Status | Where | Note |
|---|---|---|---|
| Kill switches / feature flags | Have | `config.ts` | URL flags turn off traffic, people, signs, sky and pigeons. |
| A/B captures | Have | `tools/look/run.ts`, `apps/game/perf/perf.ts` (`--root`) | The look gate and the harness compare a branch with `main`. |
| Blind review | Partial | `docs/runbooks/dot-review.md` | A second person reviews each change. The review is not blind. |
| Reference matching | Have | `tools/look/gates.ts`, `docs/runbooks/look.md` | Frames are measured against the ranges of the reference profile. |
| Look development | Have | `paper/testScene.ts`, `tools/look/` | A test card scene and six gate frames. |
| Telemetry / heatmaps | Gap | none | The game sends no data. No one knows where players stop. |
| Playtesting | Gap | none | The repository has no record of a playtest. |
| Crash reporting | Gap | none | No handler for errors or a lost drawing context exists. |
| Bisecting regressions | Partial | `tools/ops/land-prs.sh` | Squash merges keep `main` linear. No script runs a bisect. |
| Visual regression testing | Partial | `tools/look/gates.ts`, `.github/workflows/ci.yml` (`look`) | CI measures six frames. It does not compare pixels with a stored frame. |

## The 15 gaps that matter most

The order is by what a player on a phone or a first-time visitor feels first.
Each item gives the feeling today, the change, the files, the test and the size.

### 1. Teach the first minute by doing (#360)

- Today: three steps (move, turn the view, enter a vehicle) show on a first visit. A playtest with new players is open.
- Target: 4 of 5 new players are in a vehicle in 60 s or less.
- Files: `ui/firstSteps.ts`, `state/Save.ts`, `main.ts`.
- Test: an end-to-end run on a 390x844 touch profile completes the three steps and finds no key name.
- Size: medium.

### 2. Show a prompt for the action in reach (#361)

- Today: nothing says that a parked taxi opens. One step too far, the E key turns the camera.
- Change: one HUD tag for the action in reach, with the control of the active device.
- Files: `ui/Hud.ts`, `main.ts` (`nearVehicle`), `ui/controls.ts`.
- Test: the prompt shows in the frame in which the vehicle comes in reach, with no animation.
- Size: small.

### 3. Add sound and motion to enter, exit and a crash (#362)

- Today: the figure is in the seat at once, with no sound. A crash into a wall is silent.
- Change: a paper sound and a suspension dip on enter and exit. An impact event with a strength, and a knock sound.
- Files: `vehicles/VehicleBody.ts`, `vehicles/Vehicle.ts`, `audio/paperSfx.ts`, `audio/Audio.ts`, `main.ts`.
- Test: a unit test of the impact function, and an end-to-end crash that records one impact in the audio state.
- Size: medium.

### 4. Lead the camera ahead of a moving vehicle (#363)

- Today: the look-at point trails the vehicle by 0.4 s. The player sees more road behind than in front.
- Change: move the camera goal ahead along the velocity, with a limit. No lead on foot.
- Files: `camera/FollowCamera.ts`, `config.ts`.
- Test: at 20 m/s the settled look-at point is ahead by the lead distance. At rest the lead is zero.
- Size: small.

### 5. Give each vehicle an acceleration curve and a coast curve (#364)

- Today: the engine force is constant up to the top speed. All vehicles coast with the same 3 % brake.
- Change: a torque curve, a coast value and a drag value for each vehicle. A response curve for analog input.
- Files: `packages/schema/`, `world/vehicles.json`, `vehicles/VehicleBody.ts`, `vehicles/driveMath.ts`, `docs/vehicles.md`.
- Test: the time from 0 to 40 km/h and the coast distance of each type are in the documented ranges.
- Size: medium.

### 6. Add coyote time, a jump buffer and a short hop on foot (#365)

- Today: a jump press just after a kerb edge does nothing. A press just before a landing is lost.
- Change: 0.1 s of coyote time, a 0.12 s jump buffer, and a lower jump for a tap.
- Files: `player/Character.ts`.
- Test: a jump 83 ms after a ledge works, and a jump 133 ms after the ledge does not.
- Size: small.

### 7. Shake the camera on a crash, with a reduced-motion switch (#366)

- Today: a crash does not move the camera.
- Change: a trauma value that decays in about 0.5 s. Reduced motion or the switch sets the shake to zero.
- Files: `camera/FollowCamera.ts`, `ui/Cards.ts`, `config.ts`.
- Test: with reduced motion the camera matrix is the same with trauma 0 and trauma 1.
- Size: small.

### 8. Add haptics on the gamepad and on phones (#367)

- Today: a crash, a landing and a paid fare give nothing in the hand.
- Change: one haptics module. It uses the gamepad actuator and `navigator.vibrate` where they exist.
- Files: new `input/haptics.ts`, `input/Gamepads.ts` (PR #265), `main.ts`.
- Test: a stub gamepad records one pulse on a crash, and no pulse with reduced motion.
- Size: small.

### 9. Draw a route along the roads to the waypoint (#368)

- Today: the waypoint arrow points in a straight line, through houses.
- Change: a shortest path on the nav graph, drawn on the minimap and on the map.
- Files: new `map/route.ts`, `traffic/NavGraph.ts`, `map/Minimap.ts`, `map/MapScreen.ts`.
- Test: a unit test on a small graph, and a search across 9 tiles in less than 4 ms.
- Size: medium.

### 10. Recover from a lost drawing context and report errors (#369)

- Today: a phone can take the drawing context back, and the picture stops. An error goes to the console only.
- Change: a card that tells the player to reload, a save before it, and a small error report to a Pages function.
- Files: new `boot/errors.ts`, `main.ts`, new `apps/game/functions/api/report.ts`.
- Test: an end-to-end run loses the context, finds the card, reloads and resumes at the saved place.
- Size: medium.

### 11. Add a settings card: text size, motion comfort and key remapping (#370)

- Today: Latin labels are 11 px to 13 px, the keys are fixed, and the game has no motion setting of its own.
- Change: a Settings card in the pause menu with three text sizes, motion switches and a key map.
- Files: new `ui/Settings.ts`, new `state/settings.ts`, `input/Input.ts`, `ui/paperUi.css`, `ui/Menus.ts`.
- Test: a remapped action answers to the new key only. The largest text causes no overlap at 390x844.
- Size: large.

### 12. Check the map palette for colour-blind players (#371)

- Today: main roads and other roads are two red-browns. No test checks the palette.
- Change: a test that simulates three colour deficiencies on each pair of map colours. Fix the pairs that fail.
- Files: `ui/mapPaper.ts`, `map/edgeStyle.ts`, new `ui/mapPaper.cvd.test.ts`.
- Test: each pair has a colour difference of 10 or more, or a cue that is not colour.
- Size: small.

### 13. Move the interface text to one table and add Nepali (#372)

- Today: place names have two scripts. Prompts, toasts and menus are English in the code.
- Change: one string table with `en` and `ne`, a language setting, and `Intl` number formats.
- Files: new `ui/strings.ts`, the callers in `ui/` and `activities/`, `main.ts` (`say`).
- Test: each key has two texts. An end-to-end run in `ne` finds Devanagari in the pause menu and in a toast.
- Size: medium.

### 14. Add property tests and fuzz tests for the save reader and the tile reader (#373)

- Today: a bad value in storage or on the world host can stop the start for one player. The tests use hand-made cases.
- Change: seeded property tests for `parseSave`, and fuzz tests for the tile files.
- Files: `state/Save.ts`, `world/TileLoader.ts`, and new test files next to them.
- Test: 1,000 cases for each property in less than 2 s. A removed check makes a property fail.
- Size: small.

### 15. Compare the look frames with stored frames in CI (#374)

- Today: the look gate measures six frames against ranges. A change inside the ranges passes.
- Change: keep the frames of `main` as the baseline, and compare each frame of a pull request with it.
- Files: `tools/look/run.ts`, new `tools/look/diff.ts`, `.github/workflows/ci.yml`, `docs/runbooks/look.md`.
- Test: two runs of one commit differ by less than the limit. A branch without the shadow pass fails.
- Size: medium.

### Gaps that are not in the first 15

- A first aim for a first visit (golden path). Issue #360 can give it.
- An order of difficulty for the 10 missions.
- Gamepad selection in the cards (focus navigation).
- Brake signs and turn signs on traffic.
- Sound occlusion for bells behind buildings.
- Alpha to coverage on cut-out cards.
- Telemetry and a record of playtests.
- Issue #210 tracks the frame time. Issues #208 and #209 track the content.

## Rules these terms give every change

1. An input changes the state in the frame in which it arrives.
2. A repeated action does not animate.
3. Every motion obeys reduced motion: interface, camera and haptics.
4. A failed fetch degrades the game. It does not stop the game.
5. An optional part that fails to load does not stop the game.
6. A press is not lost: keep it until its reader exists or its time limit ends.
7. Each action of the player gets a sound and a visible answer in the same frame.
8. The simulation steps at a fixed 1/60 s, and random numbers have a seed.
9. Data from storage or the network goes through a parser that cannot throw into the frame loop.
10. A check that cannot run reports a warning. It does not pass in silence.
11. A change does not exceed a limit in `apps/game/perf/budgets.json`.
12. The look stays paper: no specular light, no grain, no colour fringes, and nothing scales.
