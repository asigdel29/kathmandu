# Runbook: curate one tile

Scope: one content tile, one pull request. The allowed paths are `world/tiles/<id>/**` only.
One pull request can also hold a batch of 20 tiles or fewer. See "Batches" below.
Read `docs/contracts.md` sections 2, 5, 7 and 9 first. The backlog is issue #208.

The tile kit is part of the pipeline. A fresh clone needs no other script.
The checks do not replace a map review. Inspect the terrain and the walls of neighbouring buildings in both frames.

| Command | Function |
|---|---|
| `bun run pipeline new-tile <id>` | Fetches and builds the tile and up to 8 neighbours. Prints the facts. Writes only missing starter files. |
| `bun run pipeline check <id>` | Checks the tile without edits. An error gives exit code 1. A warning needs a decision. |
| `bun run pipeline shot <id> --views iso --walk <x>,<z>` | Takes the iso and walk frames. Use tile-local metres, from 0 up to but not including 800. |
| `bun run pipeline tile-pr <id>` | Writes a draft only for a current content build that passes `check` and `validate`. |

## Steps

1. Make the branch: `git switch -c tile/<id> origin/main`.
2. Install the packages: `bun install --frozen-lockfile`.
3. Set the world host: `export WORLD_BASE_URL=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/`.
4. Start the tile: `bun run pipeline new-tile <id>`.
5. Read the facts that the command prints. The same facts are in `dist/tiles/<id>/facts.json`.
6. Do a reverse geocode of the tile centre and of the four corners. The facts give the five positions.
7. Start the game server on a free port:
   `KTM_WORLD_DIR=$PWD/dist VITE_WORLD_BASE_URL=/world/ bun --cwd apps/game vite --port 51xx --strictPort &`
8. Write the local manifest: `WORLD_BASE_URL=http://localhost:51xx/world/ bun run pipeline manifest`.
9. Take the frames: `bun run pipeline shot <id> --views iso --walk <x>,<z> --base http://localhost:51xx`.
10. Look at `dist/shots/<id>-iso.png` and `dist/shots/<id>-walk.png`.
11. Look at the real place on openstreetmap.org. Use the centre position from the facts.
12. Edit the three files in `world/tiles/<id>/`. Obey the rules in the sections below.
13. Build and check the tile: `bun run pipeline build <id> && bun run pipeline validate <id> && bun run pipeline check <id>`.
14. Correct each error. Read each warning, and correct it or give the reason in `tile.md`.
15. Repeat steps 8 to 10 after each rebuild. Check the final frames and the final `OK <id>` result.
16. Run the repository gate: `bun run typecheck && bun run test`.
17. Write the pull request body: `bun run pipeline tile-pr <id>`.
18. Complete `## Why` in `dist/tiles/<id>/pr-body.md`. Add the test result to `## Test Evidence`. End the body there.
19. Commit only `world/tiles/<id>/` with the message `feat(tile <id>): curate <neighbourhood>`.
20. Push the branch.
21. Open the pull request:
    `gh pr create --label tile --title "tile <id>: <neighbourhood>" --body-file dist/tiles/<id>/pr-body.md`.
22. Attach the iso frame and the walk frame to the pull request.
23. Monitor the checks: `gh pr checks <n> --watch`. Correct each red check.
24. Stop the game server that you started.

## Batches

Use a batch when many tiles are ready at the same time.

- Curate, check and review each tile of the batch separately, with the same rules as for one tile.
- Put only tiles that passed their review in the batch. Keep a tile that failed for a later batch.
- Give the batch the label `tile` and the title `tiles: <first id> to <last id> (<count>)`.
- The body lists each tile with its name, removals and remaining warnings.
- Make the iso frame of each tile. Make the walk frame only for a tile with a landmark or a commercial street.

## Inputs and review output

- `new-tile` asks only the world host. It tries again after 20 s, then after 40 s, when the host answers HTTP 429.
- Use `new-tile <id> --no-fetch` with local inputs. Use `--no-build` only with a current build.
- Use `--no-files` to refresh `facts.json` without changes to `world/tiles/`. The starter `tile.md` has headings and no facts.
- The starter `props.extra.json` has the suggested spawn points. Move them to the roads that fit the tile.
- `check <id> --fetch-neighbours` gets missing features and terrain, not complete neighbour builds. Without this option the check reads local files only.
- `check --all-changed origin/main` checks tile folders that differ from the common base. It includes tracked local edits but skips deleted folders.
- Add `--json` for a script. Add `--summary <file>` to append the errors and warnings in Markdown.
  If no tiles remain, the command exits with code 0 and writes no summary.
- `tile-pr` compares the build hash with the inputs. Rebuild after edits to the overrides or props. Do not use an old draft after a failure.
- For `--walk`, select a point on a road. Check that no wall blocks the view from behind the walker.
- By default, `shot` uses Explore for `<id>-iso.png` and Walk for `<id>-street.png`. Both frames omit the HUD and controls.
- `--walk` adds `<id>-walk.png` at the point you select. The default wait limit is 600 s.
- On a Mac, add `--gl metal` to `shot`. On a machine under load, add `--timeout 1200`.
- A frame is correct when no building floats or sinks, the roads continue at the tile edges, and the landmarks have a style.
- Never change other tiles, code or `world/style/**`.

## Rules for `overrides.json`

- Each building id and each road id is in `data/features/<id>.geojsonl`.
- Set `zone` when the default is wrong. A Newari core street that shows as suburban concrete is wrong.
- Set `defaultLevels` when the area is visibly taller or shorter than the default.
- Give `style`, `levels` and `roof` to the landmarks and to each building that looks wrong in the frames.
- Use `commercial_glass` only in the zones `commercial` and `old-core`. The check gives a warning in other zones.
- If most footprints are outside a mapped aerodrome, do not use the zone `airport`.
  Set the zone for the houses and give `institutional` to each building in the aerodrome. See `world/tiles/x21_y16`.

### Footprint removals

The kit does not remove buildings. It reports evidence for each `remove` edit. Check every candidate on the map.
Record the id, reason and source in `tile.md`. Keep the building if the evidence is uncertain.

| Reason | Mechanical test |
|---|---|
| Sliver | The area without courtyards is less than 6 m². |
| Clear vehicle crossing | The centreline enters and leaves at points at least 3 m apart. Its midpoint is at least 1.5 m from every wall. |
| Substantial carriageway overlap | One vehicle way covers at least 3 m² **and** 25% of the footprint. The check uses the drawn width, including overrides. |
| Grounds instead of a building | The area exceeds 3,000 m². Separate buildings inside support a **warning**, not proof. Verify the outline in the map history. |

- Check the road and building tags on openstreetmap.org. The snapshot can omit `covered`, `tunnel`, `bridge`, `layer` and `level`.
- Keep a building over a passage or on another level. Keep roofs, bridges, gates, gatehouses and carports.
- You can remove a `building=roof` footprint when a road or footway runs inside it. The build draws it as a solid block. The facts do not suggest this removal.
- A footway, a corner touch or the depth of one corner in a lane does not justify removal.
- The check joins parts of the same way at tile edges. It excludes courtyards and counts each patch of carriageway once.
- With no other reason, an area from 6 to less than 12 m² gives a warning. Size alone does not justify removal.
- A grounds candidate needs `building=yes`, no mapped height or storeys, and two separate retained buildings wholly inside.
  Each inner footprint must cover at least 12 m². The check fails if `tile.md` omits the outline id.
  A citation does not prove that an outline is grounds. Verify the source before you accept the warning.
- `new-tile` excludes named buildings, points of interest and warnings from the removal suggestions. Inspect possible grounds separately in `facts.json`.

## Rules for `props.extra.json`

Coordinates are tile-local metres. `y` is the terrain height minus 1300. The check uses the terrain triangles of the build.
If the surface is missing or stale, the check can reconstruct it from the raw heights and roads. Rebuild before review.
Missing neighbour features limit the edge checks. Resolve the warning with `--fetch-neighbours`.

| Prop | Rule | Result of the check |
|---|---|---|
| Each prop | `0 ≤ x < 800` and `0 ≤ z < 800` | Error |
| Each ground prop | `y` is not more than 0.3 m from the built terrain | Error |
| Each ground prop | The prop is not in a building footprint of the tile or of a neighbour | Error |
| `prayer_flags` | On a building of this tile, `y` can match the roof within 0.3 m. The ground rules then do not apply | - |
| `sign`, `awning`, `shutter` | Within 3 m of a wall, `y` can also match its base on the owner's terrain, including a neighbour | - |
| `taxi_spawn`, `ped_spawn` | `y` can also match the game's bilinear height at the spawn point | - |
| `sign`, `awning` | The prop is 0.3 m to 0.6 m in front of a wall | Warning |
| `taxi_spawn`, `ped_spawn` | The prop is 1.2 m or more from each wall | Error |
| `shrine` | The prop is 2 m or more from each wall | Error |
| `shrine` | The prop is 4.5 m or more from each vehicle road centreline, and 1.5 m or more from the carriageway edge | Error |
| `prayer_flags` | The prop is 3 m or more from each vehicle road centreline | Error |
| `taxi_spawn` | The tile has 2 to 4 | Error. Warning when the tile has less than 150 m of vehicle road |
| `ped_spawn` | The tile has 6 to 10 | Error. Warning when the tile has less than 150 m of vehicle road |

- Check the walls and vehicle roads on both sides of a tile edge. Only local road length affects spawn counts.
- Put a shrine at each Hindu or Buddhist `amenity=place_of_worship` point that has no building. Move it off the road.
  Do not put a shrine at a church or a mosque: the model has a bell, a butter lamp and a tika mark.
- Put signs and awnings along the busiest commercial street.
- Put prayer flags near stupas.
- Put the taxi spawn points on the widest road, on the left side of the direction of travel.
- Put the walker spawn points on footways and market streets.

## Rules for `tile.md`

Format:

- The first line is `# <id> - <name>`. A hyphen or a dash is permitted.
- Then write 3 to 6 fact bullets: what the place is, what people do there, and one sensory detail.
- Then write at least one entry under `## POIs`. Each line is `<feature id> - <name> - <one line>`.
- Keep the part number, such as `#0`, when the partition splits an area.
- Then write the section `## Mission hooks`. Write 2 or 3 ideas of one line each, with tile-local coordinates.
- Write a coordinate pair as `(590, 44)` or as `(x 590, z 44)`. Hooks can name an edge at 800 m.
- Write sentences of 25 words or fewer.
- A Devanagari name is permitted. Add the romanised name in parentheses.
- Do not use the words that `CONTINUE.md` section 4 rule 3 prohibits. The check gives an error for each.

Facts. The reviews of the first 230 tiles made these rules:

- Do not write a statement from memory. Each statement comes from the facts, the map or a source that you name.
- Take the municipality and the ward from a reverse geocode of the centre and of the four corners. A tile can be in two municipalities.
- Count with a script. Take each number from `facts.json` or from the features file. The check counts again the kinds that it knows.
- Do not write a superlative that you did not compute. "The largest footprint" needs the list of footprints by area.
- Write a legend as a legend: "Local accounts say ...". Do not write a legend as a fact.
- A tile can have the name of a place that is outside it. Say so, and give the computed distance from the facts.
- Take a romanised name from the Latin name on the map or from an official source. Do not make your own transliteration.
- Cite a feature id only when it is in the snapshot. If an id is from the live map, say so in the line.
- If you are not sure, say less.

## Definition of done (the review examines these)

- `ci / test` and `ci / tiles` are green. Confirm that `ci / tiles` ran `pipeline check` on the changed tile.
- `bun run pipeline check <id>` prints `OK <id>`. Each warning that stays has a reason in `tile.md`.
- The iso frame and the walk frame are in the pull request.
- The body of the pull request is complete.
- After the merge, tick the tile in issue #208.
