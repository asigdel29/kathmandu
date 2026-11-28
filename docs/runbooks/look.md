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
| `clips()` | the hero's card pairs that cut into each other (empty until the hero is a paper model) |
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
| Test card | `index.html` | `test` | `storybook` |
| Hanuman Dhoka, x14_y17 | `index.html?tile=x14_y17&x=-6169&z=-463&t=12:00` | `overview midrise key` | `storybook` |
| Thamel at night, x15_y18 | `index.html?tile=x15_y18&x=-5731&z=-1801&t=20:30` | `overview` | `night` |
| Swayambhu at dusk, x12_y18 | `index.html?tile=x12_y18&x=-7822&z=-1606&t=16:45` | `overview` | `dusk` |

The explicit `x`/`z` spawns put the hero on open ground with the subject in view; without them the start is the nav
node nearest the tile centre.

## Measuring

```sh
uv run --with numpy --with pillow python $PAPER_KIT/scripts/measure.py apps/game/frames/overview.png --profile storybook
```

Profiles: `storybook` (day), `dusk` (golden hour and dusk), `night`. The gates are a floor, not proof: look at every
frame at 100 % and at a 3x crop against the spec's BANNED line (`docs/contracts.md` section 7).

## Tuning

- Moods (key, fill, sky, shadow tint, lit panes, lamp pools, lens and grade per mood) and the schedule that blends
  them: `apps/game/src/paper/moods.ts`.
- Palette: `apps/game/src/paper/palette.ts` (from the spec's PALETTE line, nothing else).
- Lens defaults (`LENS_DAY`): focus band, blur, edge line, contact occlusion, grade, haze.
- Camera: `apps/game/src/camera/FollowCamera.ts` (FOV, pitch range, distance, spring lag).
- Material check: `?test` (`apps/game/src/paper/testCard.ts`) under the day light; fix the material there first.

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
