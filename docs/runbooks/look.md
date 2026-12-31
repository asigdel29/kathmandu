# Runbook: the paper look (captures, measures, the test card)

The game has one look, paper (`apps/game/src/paper/`, target `docs/paper-spec.md`). Every `paper` PR attaches review
frames captured on the fixed clock through the capture hook, and the measure table of each.

## Setup (once)

The capture and measure scripts ship with the paper kit (`scripts/capture.py`, `scripts/measure.py`,
`scripts/ab_sheet.py`); the kit's checkout path is `$PAPER_KIT` below. They need Python 3 with Playwright, NumPy and
Pillow, run through `uv` so nothing is installed system-wide:

```sh
uv run --with playwright python -m playwright install chromium
```

## The capture hook

`window.__papercraft` (`apps/game/src/paper/hook.ts`, wired in `main.ts` and `paper/testScene.ts`):

| Member | What it does |
|---|---|
| `restart()` | back to t = 0: the start position, heading, camera and time of day |
| `step(sec, fps = 60)` | stops the live loop and advances the game on the fixed clock, then renders |
| `resume()` | back to the live loop |
| `cards()` | standing pieces whose origin is in frame (meshes and prop instances) |
| `clips()` | the hero's card pairs that cut into each other: idle, two stride cycles, the jump and seated (empty is the rule) |
| `walkPath(points)` | walks the hero through waypoints on the fixed clock (`walk=` shots) |
| `look(x, z, dist?, y?)` | holds the camera on a point until `restart()` |

Every review frame is `restart(); step(T)`, never a grab of the free-running loop.

## Capturing

`capture.py` serves a folder as plain files; `apps/game/index.html` served that way forwards to the dev server with
the same query (`dev=<origin>`, default `http://localhost:5173`), so the hook runs against the real game.

```sh
VITE_WORLD_BASE_URL=<world base, docs/contracts.md section 10> bun run dev     # leave running

uv run --with playwright --with numpy --with pillow python $PAPER_KIT/scripts/capture.py apps/game \
  overview midrise key "walk=-6160,-470;-6150,-480" --size 1920x1080 \
  --page "index.html?tile=x14_y17&x=-6169&z=-463&t=12:00"
```

Frames land in `apps/game/frames/` (ignored by git). Shots: `overview` = `restart(); step(3.2)`, `midrise` =
`restart(); step(0.8)`, `key` = `?diag=key` (the key light alone: fill, sky and shadow leak off), `test` = the
`?test` page, `mood=NAME`, `look=X,Z[,DIST]`, `walk=X,Z;X,Z;...`. Add `&dev=http://localhost:51xx` to `--page` when
the dev server runs on another port.

URL parameters the look reads: `t=HH:MM` (game clock; `P` pauses it), `mood=day|golden|dusk|night` (hold one mood),
`diag=key`, `test`, `view=follow|iso|street` (`street` is a debug flag only).

## The spec's QA frames (1920x1080)

| Frame | `--page` query | Shots | Profile |
|---|---|---|---|
| Test card | `index.html?t=12:00&weather=clear&date=2026-02-01&tihar=0` | `test` | `storybook` |
| Hanuman Dhoka, x14_y17 | `index.html?tile=x14_y17&x=-6169&z=-463&t=12:00&weather=clear&date=2026-02-01&tihar=0` | `overview midrise key` | `storybook` |
| Thamel at night, x15_y18 | `index.html?tile=x15_y18&x=-5731&z=-1801&t=20:30&weather=clear&date=2026-02-01&tihar=0` | `overview` | `night` |
| Swayambhu at dusk, x12_y18 | `index.html?tile=x12_y18&x=-7822&z=-1606&t=16:45&weather=clear&date=2026-02-01&tihar=0` | `overview` | `dusk` |

The query ends with `weather=clear&date=2026-02-01&tihar=0` on every gate frame: the clock defaults to Kathmandu's real time and
the weather to the live feed, and a gate frame must not move with either (the date is the one where sunset falls at the
authored 17:45, so the 16:45 frame is the dusk it is meant to be).

The explicit `x`/`z` spawns put the hero on open ground with the subject in view; without them the start is the nav
node nearest the tile centre.

## The pinned world

The gate frames come from the manifest in `tools/world-pin/`, so a publish does not change them. After a publish,
move the pin (`docs/release.md`). `LOOK_WORLD_MANIFEST= bun run look` captures with the live manifest.

## Measuring

`bun run look` runs all of this for the spec's QA frames (and is the `ci / look` job); the review procedure is in
`docs/runbooks/dot-review.md`. By hand, one frame:

```sh
uv run --with numpy --with pillow python $PAPER_KIT/scripts/measure.py apps/game/frames/overview.png --profile storybook
```

Profiles: `storybook` (day), `dusk` (golden hour and dusk), `night`. The gates are a floor, not proof: look at every
frame at 100 % and at a 3x crop against the spec's BANNED line (`docs/contracts.md` section 7).

## Frame diff (stored references)

The ranges above pass a frame that moved a shadow or lost a print. So `bun run look` also compares every gate frame
with a stored reference of the same platform (`tools/look/diff.ts`):

- The references are in `tools/look/reference/<platform>/<frame>.png`, at 480x270 (1/4 of the capture). The CI runner
  is `linux-swiftshader`. A local run without GL flags is `darwin-default` or `linux-default`; `LOOK_REF_PLATFORM` sets
  another name. Only `linux-swiftshader` is committed: the frames of another renderer differ from it.
- Both frames are averaged over 4x4 pixel blocks, then compared pixel by pixel with the YIQ colour delta (0 to 1).
  A pixel over 0.1 is "changed". The block average removes the noise of a software renderer (single pixels, edge
  steps); a moved shadow or a lost print covers whole blocks.
- Limits, the same for every frame (`DIFF_LIMIT`): at most 0.1 % changed pixels (about 130 of 129,600: a block of
  45x45 px at full size) and a mean luma difference of at most 0.004 (one grey level over the whole frame).
- A frame over a limit fails the job. With the `paper` label on the pull request, it warns: the review accepts the
  new frames. A frame without a reference warns `no baseline`; it does not pass in silence.
- The report (job summary and the PR comment) has a table per frame: the result, the changed share, the mean luma
  difference. The artifact `look-diff-<run id>` holds `diff/<frame>.png` (reference, frame, change in red) and
  `reference/<platform>/<frame>.png` (the frames of this run at reference size).

Measured noise on the CI runner: 0. Two `ci / look` runs of the same frames (22 Dec 2026: the run that made the
references, then the next run on the same look) gave the same reference PNG bytes: 0.00 % changed and mean 0.0000 on
all six frames. The full-size frames of three earlier runs that did not change the look were byte-equal too. SwiftShader
renders the fixed clock the same way every time. The limits leave room for a runner whose processor makes the software
renderer round differently. Turning the shadow pass off fails every frame in CI: 1.55 % changed on the test card,
20.7 to 63.0 % on the five world frames.

### Refreshing the references

Refresh them in the pull request that changes the look on purpose, after its `ci / look` run:

```sh
bun run look:refs -- --run <run id>        # the run id is in the report; needs gh, logged in
git add tools/look/reference/linux-swiftshader && git commit -m "test(look): refresh the reference frames"
```

`--from <dir>` takes the files from a folder instead (a `frames/` folder or an artifact downloaded by hand). The next
run compares with the new references and passes. The pull request diff shows the old and the new frames: look at both.
Locally, `bun run look -- --update` stores the frames of the run as the references of the local platform.

## Tuning

- Moods (key, fill, sky, shadow tint, lit panes, lamp pools, lens and grade per mood) and the schedule that blends
  them: `apps/game/src/paper/moods.ts`.
- Palette: `apps/game/src/paper/palette.ts` (from the spec's PALETTE line, nothing else).
- Lens defaults (`LENS_DAY`): focus band, blur, edge line, contact occlusion, grade, haze.
- Camera: `apps/game/src/camera/FollowCamera.ts` (FOV, pitch range, distance, spring lag).
- Material check: `?test` (`apps/game/src/paper/testCard.ts`) under the day light; fix the material there first.

## Buildings (printed facades and the rise)

`apps/game/src/paper/buildings/`. Each tile's `buildings.glb` is two merged meshes (walls, roofs). At load the buildings
are recovered by welding vertices and taking connected components (`groups.ts`), and every vertex gets two attributes
(`bake.ts`): `_bld` = print variant, eave height, rise start, fold start; `_bhg` = base height, seed. The materials
(`material.ts`) read them: the facade picks its storeys from the building's height (the ground floor band once, the
storey band repeated, the parapet band under the roof), the roof picks poured slab, corrugated tin or kraft tile.

- Prints (`prints.ts`): 9 styles x 5 variants of facade (8 x 8 m cell, 36 px per metre) and 3 kinds x 5 variants of
  roof, painted on first use, cached in two texture arrays (`atlas.ts`) so a tile still draws with two meshes. The
  facade's alpha carries the pane mask; at night 42 % of the panes (chosen per building, column and storey) light up.
- The rise (`rise.ts`): the kit's flap spring baked into a curve, read in the vertex shader. Each wall quad hinges on its
  own base edge and falls inward, outer face up; the roof lid closes straight down last. Nearest the hero first, 0.07 s
  apart; fold is the reverse. The streamer arms a tile when it is added and folds it when it is unloaded; far-ring
  tiles (lod 1) get plain card and do not rise.
- Roofs from far out (`FAR_ROOF` in `materials.ts`): a flat roof is as pale as the ground, and past 320 m there is no cast
  shadow. So the flat roofs turn to `PALETTE.roofFar` while the free camera goes from 700 m to 1500 m. Walk, drive and
  the near free camera keep the pale slab. The painter of the valley overview uses the same colour: change the two together.
- Frames: `time=0.12` and `time=0.2` shots show a tile mid-rise (the spring is at its first peak by 0.3 s, so the
  `midrise` shot at 0.8 s shows only the quiver); `restart()` re-arms every tile on the rise clock's zero.
- Tests: `prints.test.ts` (value steps, accent colour and pane mask per style and variant), `rise.test.ts` (curve,
  nearest-first order on a synthetic tile, grouping, the pose of a folding wall).

## The printed valley page

The ground, roads, river and hills are one printed page per tile (`apps/game/src/paper/page/`), not meshes of their own.

- **What is drawn where.** `tilePage.ts` builds the page mesh from the tile's heightfield and draws two small mask canvases
  from the loaded model files (`roads.glb` ribbons, `water.glb`, the roofs of `buildings.glb`) and from `nav.json`
  (zebra bars, centre line). Mask 1 (2048 px at full detail, 1024 in the next ring): R asphalt, G footpaths and tracks,
  B markings. Mask 2 (1024 px, 2048 where there is water): R river, G building roofs (their blur tells lots from
  courtyards). `pageMaterial.ts` prints everything else in the fragment shader from the land-cover weight textures
  (`cover.ts`, one texel per terrain vertex) and world-space noise, so tile prints meet without a seam. The road, river and
  marking meshes are not added to the scene; `nav.json` and the physics heightfield are unchanged.
- **Contour hills.** `contour.ts` builds the stepped relief where the terrain is at least 8 m above the lowest ground within
  75 m (neighbour tiles' heights are fetched for the halo, so hill outlines continue across tile borders): a card layer
  every 8 m on global multiples of 8 m, each a value step lighter, walls in card colour, the page under the hill lowered.
  The smooth heightfield stays the truth for physics; the player is drawn on the nearest step top
  (`Character.footLift`, `TileStreamer.stepOffsetAt`, at most 4 m).
- **Checking it.** `window.__papercraft.pageStats()` lists, per loaded tile, the mask draw time, the build time, the hill's
  card count, the road triangle count and the mask size. Tests: `page/cover.test.ts` (shared tile edges agree within 1/255),
  `page/contour.test.ts` (a 40 m hill is 5 layers; steps agree across a tile border), `page/geometry.test.ts`.
- **Spawn points for page frames.** Open farmland: `tile=x31_y15&x=7296&z=648` (x30_y12 itself has no farmland cover in the
  data). Bagmati bank: `tile=x16_y16&x=-4900&z=300`. Swayambhu steps: `tile=x12_y18&x=-7823&z=-1597&t=16:45`.

## Interface frames (the paper UI)

`?capture` hides every overlay, so the world frames above show the lens only. The interface is captured from the same
page without that flag, on the same fixed clock:

```js
const P = window.__papercraft; P.restart(); P.step(3.2);          // the world, risen
```

URL parameters the UI reads: `?slowmo=N` multiplies every card transition by N (a 5x slow-motion review capture is
`?slowmo=5`), `?debug` shows the plain-text status line (tile, position, fps, traffic), `?reset=1` clears the save,
including the "controls seen" flag, so the first-run steps show again.

Deterministic transition frames: a card moves by CSS transition, so freeze it where you want it:

```js
document.querySelector('.hud-tr .btn.icon').click(); P.step(0.05);     // a pointer press: the pause card tilts in
await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 30; });   // 30 ms into its 180 ms
```

A key press (P, M, J, N, Esc) leaves `document.getAnimations()` empty: repeated actions do not animate. The motion
contract is `docs/paper-spec.md`, Interface motion; `apps/game/src/ui/motion.test.ts` holds the stylesheet to it.

## The clock, the sun and the weather (F2)

`apps/game/src/world/` (clock, sun) and `apps/game/src/weather/` (data, mapping), drawn by `apps/game/src/paper/weatherPaper.ts` and
`paper/tiharStrings.ts`.

- **Clock.** With no `?t=` the game time is Kathmandu's real time (`Asia/Kathmandu`, UTC+5:45, no daylight saving) and runs at real
  speed; the HUD tag shows `live`. `?t=HH:MM` (or the sky card's **Play day**) runs the day fast, 1 game hour per 2 real minutes (tag:
  `play`); **Live clock** returns. `?date=YYYY-MM-DD` sets the day the sun and Tihar are computed for (default today, in Kathmandu). A
  saved session restores its time only if it was a played day.
- **The sun.** `sun.ts` computes elevation and azimuth for an instant and sunrise, solar noon and sunset for a local day (NOAA
  equations). `moodAt(hours, sun)` moves the dawn and dusk windows of the four moods to the day's sunrise and sunset (the authored
  schedule is built around 06:30 and 17:45): in December golden hour comes about half an hour earlier, in June more than an hour later.
- **Weather.** `WeatherSystem` serves the live feed (`api.open-meteo.com` every 10 minutes, `air-quality-api.open-meteo.com` every 30,
  polled from the game loop) or a preset: `?weather=live|clear|overcast|rain|mist`; `?clearair=1` is "Preview clear air" (pristine
  PM2.5 and visibility; cloud, rain and wind stay). Offline or stale data (over 40 minutes) falls back to a default dusty sky and the
  HUD hides the temperature. Mapping (`weather/mapping.ts`): cloud softens the key (to 0.55) and lifts the fill (to 1.4); rain
  turns on tissue strokes and darkens the page a step (exposure 0.9); PM2.5 and visibility set the lens haze (0.35x clear to 2.2x
  hazy, starting nearer when hazy, warm pale dust or cool pale mist); wind scales prayer-flag and banner sway (0.35x to 1.5x).
  Rain and mist are paper pieces (`weatherPaper.ts`): thin strokes of tissue, and pale folding-screen sails of card in three stepped
  values that stand on their crease and fold flat again; never a colour over the frame. The sky card (HUD cloud button) holds the clock
  and weather choices and the Open-Meteo credit.
- **Tihar.** `weather/tihar.ts` has Laxmi Puja per year (2026 to 2032), strings are lit two days either side. On the cores (zones
  ending `-core`) strings of paper bulbs hang between the street poles and rise on the line between the poles' feet (`?tihar=1` shows
  them out of season, `?tihar=0` hides them). The bulbs' lit cores follow the night glow.
- **Frames.** `?date=2026-11-30&t=14:00&weather=clear` (and `overcast`, `rain`, `mist`, `live`) at the Hanuman Dhoka spawn of the QA
  table above; `tile=x14_y17&x=-5762&z=-372&t=20:30&date=2026-11-08` for the Tihar strings. The live frames need network: the game
  waits up to 2 s for the first answer before its first frame.
- **Tests.** `world/sun.test.ts` (solstice noon elevation within 1 degree of 90 - latitude +/- 23.44, published day length on both solstices),
  `weather/weather.test.ts` (parsing, the poller with the API blocked, the PM2.5-to-haze mapping), `weather/tihar.test.ts`,
  `weather/placement.test.ts`, `weather/strings.test.ts`; `apps/game/e2e/weather.spec.ts` blocks and mocks the API in a browser.

## Drive activities (F4)

`apps/game/src/activities/` (the rules: `taxi.ts`, `momoRun.ts`, `busRoute.ts`, `rideshare.ts`, `rush.ts`; the paper people: `ActivityWorld.ts`) and
`apps/game/src/ui/` (`ModeBar`, `DrivePicker`, `ActivityHud`, `Toaster`). The activities read two optional per-tile artifacts, `places.json` and
`transit.json` (docs/contracts.md section 14); a world published without them shows "Waiting for the map to load…" in the taxi, momo and ride
share cards, and the bus route finds no route.

- **Start one from the URL.** `?activity=taxi|bus|momo|ride|free` (with `&vehicle=` or the vehicle the activity prefers) starts it at ready;
  `restart()` starts it over. G opens the Drive picker, B the Sail picker and T the Fly picker; 1 and 2 answer a question card.
- **Frames.** `tile=x15_y17&t=12:00` is the busiest bus and places data in the valley (25 routes, 160 places in the tile). The state is readable
  from `window.__ktm.drive.system` (`view()`, `markers()`, `actors()`) and `window.__ktm.drive.data` (`places()`, `routes()`); `drive.relocate(type, {x, z})`
  puts a vehicle on the road nearest a point without touching the running activity. A question card opens by CSS transition, so a still of it is
  taken after a few `requestAnimationFrame`s, or with the animations paused (see Interface frames above).
- **Slow motion.** `?slowmo=5`, then pause `document.getAnimations()` at fixed times as in Interface frames; the table in the PR is read from
  `getAnimations()` at 1x (`effect.getTiming()` gives duration and easing of every transition).
- **Tests.** `taxi.test.ts` (the meter: flag fall, per 200 m, waiting, night after 21:00), `momo.test.ts` (the heat bar over 360 s, tips by heat left),
  `busRoute.test.ts` (route order, only the next stop counts), `rush.test.ts` (the clock curve), `ActivitySystem.test.ts` (each run end to end),
  `kerbs.test.ts`, `filter.test.ts` (motorbikes filtering), `ui/driveUi.test.ts` and `ui/timing.test.ts` (the interface contract).
