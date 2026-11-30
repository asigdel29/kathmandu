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
