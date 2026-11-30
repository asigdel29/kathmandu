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

`bun run look` runs all of this for the spec's QA frames (and is the `ci / look` job); the review procedure is in
`docs/runbooks/dot-review.md`. By hand, one frame:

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
