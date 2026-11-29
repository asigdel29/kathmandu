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
- Frames: `time=0.12` and `time=0.2` shots show a tile mid-rise (the spring is at its first peak by 0.3 s, so the
  `midrise` shot at 0.8 s shows only the quiver); `restart()` re-arms every tile on the rise clock's zero.
- Tests: `prints.test.ts` (value steps, accent colour and pane mask per style and variant), `rise.test.ts` (curve,
  nearest-first order on a synthetic tile, grouping, the pose of a folding wall).

## Interface frames (the paper UI)

`?capture` hides every overlay, so the world frames above show the lens only. The interface is captured from the same
page without that flag, on the same fixed clock:

```js
const P = window.__papercraft; P.restart(); P.step(3.2);          // the world, risen
document.querySelector('.card[data-open=true] .btn.primary').click(); // dismiss the first-load controls card
```

URL parameters the UI reads: `?slowmo=N` multiplies every card transition by N (a 5x slow-motion review capture is
`?slowmo=5`), `?debug` shows the plain-text status line (tile, position, fps, traffic), `?reset=1` clears the save,
including the "controls card seen" flag, so the first-load card shows again.

Deterministic transition frames: a card moves by CSS transition, so freeze it where you want it:

```js
document.querySelector('.hud-tr .btn.icon').click(); P.step(0.05);     // a pointer press: the pause card tilts in
await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 30; });   // 30 ms into its 180 ms
```

A key press (P, M, J, N, Esc) leaves `document.getAnimations()` empty: repeated actions do not animate. The motion
contract is `docs/paper-spec.md`, Interface motion; `apps/game/src/ui/motion.test.ts` holds the stylesheet to it.
