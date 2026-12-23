# Runbook: reviewing a paper PR (frames and the look gate)

Every PR that touches the look (`apps/game/**`, above all `apps/game/src/paper/**`) gets the `ci / look` job. The gate
is a floor; this runbook is the review that sits on top of it. A frame that does not read as paper is rejected even
when every gate passes.

## 1. What the job gives you

`bun run look` (`tools/look/`) builds the game, captures the spec's QA frames at 1920x1080 on the fixed clock
(`restart(); step(T)` through the capture hook, `docs/runbooks/look.md`) and measures each with the profile that fits
it. It uploads the `look-frames-<run id>` artifact (`*.png`, `report.txt`, `summary.md`) and comments the summary
table on the PR.

| Frame | View | Profile |
|---|---|---|
| `test-card` | the paper test card under the day light | storybook |
| `hanuman-overview`, `hanuman-midrise` | Hanuman Dhoka at noon, settled and 0.8 s into the rise | storybook |
| `hanuman-key` | the same view lit by the key alone (shadow shapes; diagnostic, never fails) | storybook |
| `thamel-night` | Thamel at 20:30 | night |
| `swayambhu-dusk` | Swayambhu hill at 16:45 | dusk |

Results: **PASS** (every gate passes), **WARN** (detail and density notes: print detail, bare area, paper tooth,
corner luma, tilt-shift; they pass), **FAIL** (a hard metric outside its range, a failed capture or a black frame).
The hard metrics are `lumaP5`, `lumaP50`, `lumaP95`, `clipPct`, `satMean`, `greenPct`, `shadowWarmth` and
`highlightWarmth`: exposure, clipping, saturation, and the colour of shadows and paper whites.

`tools/look/known.json` lists the hard WARNs that exist on main today, each with a limit it may not cross and the
reason. They show as `known:` in the table. A PR that fixes one deletes its entry; a PR that makes one worse than its
limit fails. Never widen a limit to get a PR through: say why in the PR and let the reviewer decide.

## 2. Open the frames

```sh
gh pr checks <n>                                   # ci / look: pass, fail, or skipped-as-no-change
gh run download <run id> -n look-frames-<run id> -D /tmp/look-pr
```

The same run id is in the PR comment's link. Open every `*.png` at 100 % and crop a 3x region of the sharp band
(the hero's surroundings) and of the bottom edge. `report.txt` holds the summary, the key numbers and each frame's full
measure table with the hint for every WARN.

## 3. Compare before and after

The base is the last `ci / look` artifact on main (same views, same clock):

```sh
gh run list --workflow ci --branch main --status success --limit 1 --json databaseId
gh run download <that id> -n look-frames-<that id> -D /tmp/look-main
```

Put `hanuman-overview`, `thamel-night` and `swayambhu-dusk` side by side with the PR's, and read the key numbers in
`report.txt` for both. Anything the PR did not mean to change must not change: a moved layout, a shifted
palette, a lost shadow. A PR that claims a look improvement must show it in these pairs; a PR that touches no look
must leave the frames equal (same numbers to the third digit on the same renderer).

## 4. Check each frame

Against the paper spec (`docs/paper-spec.md`) and the paper kit's section 8 checklist:

- Ground past every edge: no sky, horizon, table, book edge or backdrop; the camera looks down into the world.
- Dead matte: no gloss, sheen, reflections or bloom; under about 1 % of pixels clipped.
- Shadows have the world's colour (warm amber by day, plum at dusk, navy at night) and fall sideways and behind; none
  is grey or black; every standing piece touches the ground (contact darkening). Check this in `hanuman-key`.
- Cut edges: a thin dark line at each silhouette and a pale highlight only on the lit side; no even pale halo, no
  edge-on slivers, nothing along folds.
- Prints are layered collages (three or more value steps, a lip and a short shadow per layer, an ornament, a contrasting
  accent), never a flat fill or noise on a fill.
- No stamped clones: 4 to 6 seeded variants per kind, twins at least 3 piece-widths apart, at most about 3 identical
  props in view.
- Density: the sharp band is packed (`barePct` at most about 55 once the content has landed), the open ground is mostly
  outside it, there is a leading line, the subject is off-centre, big blurred pieces overlap the bottom edge.
- One sharp band across the subject, blurred above and below; the hero stays inside it.
- Palette and saturation are this valley's (spec PALETTE line): muted greens, cream not white, ink not black.
- Where the PR moves things: no card cuts into another (`__papercraft.clips()` is empty), nothing pops in or scales.

## 5. Reject on sight

Reject a frame, whatever the table says, when it shows any of:

- **Sky or horizon**, or any edge of the page.
- **Grey or black shadows**, or a colour fog or sepia filter over the frame.
- **Gloss**: specular highlights, reflections, glow.
- **Stamped clones**: the same piece repeated across the frame, a visible tile grid, confetti scatter on an empty plain.

Also reject for: flat vector fills, a hero that is one flat card, a standing card where a built form belongs, scale-pop
or fade-in motion, white or neon colour, a frame whose numbers moved with no visible reason.

The full list is the paper kit's look reference, section 12 (the fake-paper tells), each with its fix: quote the row
in the review so the fix is clear.

## 6. Run it yourself

```sh
bun run look                 # builds, captures, measures; frames and report land in frames/ (ignored by git)
bun run look -- --setup      # once: installs the capture browser (needs uv)
bun run look -- --skip-build --only hanuman-overview,thamel-night
LOOK_BREAK=exposure bun run look   # the exposure doubled behind a test flag: must exit 1
```

CI uses software GL, so its pixels differ slightly from a machine with a GPU; compare CI frames with CI frames.

## 7. Changing the gate

- A new QA frame: one row in `tools/look/frames.ts` (page query, shot, profile), then `bun run test`.
- A new hard metric or a tolerated gap: `tools/look/gates.ts`, `tools/look/known.json`; both are covered by
  `tools/look/gates.test.ts`.
- The browser and library pins are in `tools/look/pins.json`; the capture and measure scripts are vendored in
  `tools/look/kit/` unchanged (MIT, `docs/credits.md`).
- Making `ci / look` required: only after it has passed three times on main. The orchestrator flips branch protection;
  the job always reports a result (it skips its steps when no game, gate or workflow file changed), so requiring it does
  not block unrelated PRs.

## 8. Tile pull requests: the mechanical check, then facts and frames

A tile pull request (label `tile`, `world/tiles/<id>/**`) has two parts: a mechanical check and a review by a person.
`ci / tiles` builds and validates changed tiles. It checks the remaining tile folders against the current base of the pull request.
An error fails the job. The job summary shows the errors and warnings. Without `WORLD_BASE_URL`, the job skips these steps.
The check reads the tile files, the built terrain and the features of up to 8 neighbours.
It can reconstruct a neighbour's terrain from the raw heights and road overrides without a full build.
`docs/runbooks/tile.md` gives each limit.

What the check measures:

| File | The check finds |
|---|---|
| `overrides.json` | Unknown ids, schema errors, removals without geometric evidence and `commercial_glass` outside its zones. |
| `props.extra.json` | Tile bounds, terrain heights, wall and vehicle road clearance across seams, spawn counts and the sign and awning band. |
| Airport tiles | The zone `airport` when most footprints are outside the aerodrome. A building in the aerodrome with no style. |
| `tile.md` | The heading, 3 to 6 facts, a non-empty POI section, 2 or 3 hooks, coordinates, ids, selected counts, sentence length and prohibited words. |

Read the local report for the area, road id and evidence for each removal:

```sh
bun run pipeline fetch-inputs <id> && bun run pipeline build <id>
bun run pipeline check <id> --fetch-neighbours     # add --json for a script
bun run pipeline check --all-changed origin/main   # each tile that the branch changes
```

What you must verify:

1. Read each warning in the job summary. Accept a warning only when `tile.md` gives the reason.
2. Check every removal on openstreetmap.org, even when the check reports `INFO`.
   - Read the road and building tags. The snapshot can omit `covered`, `tunnel`, `bridge`, `layer` and `level`.
   - Keep a building over a passage or on another level. A footway or a corner overlap is not a reason to delete it.
   - Verify a real sliver for a size warning. Check the actual vehicle carriageway for a road conflict.
   - For a grounds outline over 3,000 m², verify the enclosed buildings and the map history. Require the source in `tile.md`.
   - Do not accept a removal on size alone. A large structure can be a real building.
3. Do a reverse geocode of the tile centre and of the four corners. Compare the municipality and the ward with `tile.md`.
4. Compare each fact with the map and with `dist/tiles/<id>/facts.json` (`bun run pipeline new-tile <id> --no-files`).
   - A statement has a source: the facts, the map or a named reference.
   - A superlative has a computed list behind it.
   - A legend is written as a legend.
   - A tile with the name of a place outside it says so, with the computed distance.
   - A romanised name comes from the Latin name on the map or from an official source.
5. Open the iso frame. Compare the terrain and buildings on both sides of each tile edge.
   No building floats or sinks. The roads continue at the tile edges. The landmarks have a style.
6. Open the Walk frame from `shot --walk`. CI also captures `<id>-street.png` in Walk at the default street spawn.
   Compare the storeys, facade styles and signs with the real street.
7. Make sure that the files changed are only in `world/tiles/<id>/` and that the body of the pull request is complete.

For a batch, do these steps for each tile. One tile that fails holds the batch: correct it, or take it out of the batch.
The screenshot step of `ci / tiles` stops after 8 minutes, so a batch can miss frames. Make the missing frames locally.

Send the pull request back when an item fails. Merge only when the review passes and CI is green.
