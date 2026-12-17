# Runbook: curate one tile

Scope: one content tile, one pull request. The allowed paths are `world/tiles/<id>/**` only.
Read `docs/contracts.md` sections 2, 5, 7 and 9 first. The backlog is issue #208.

The tile kit is part of the pipeline. A fresh clone needs no other script.

| Command | Function |
|---|---|
| `bun run pipeline new-tile <id>` | Fetches and builds the tile and its 8 neighbours. Prints the facts. Writes the starter files. |
| `bun run pipeline check <id>` | Does the mechanical review. The exit code is 1 when the tile has an error. |
| `bun run pipeline shot <id> --views iso --walk <x>,<z>` | Takes the iso frame and the walk frame. |
| `bun run pipeline tile-pr <id>` | Writes the body of the pull request. |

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
15. Do steps 9, 10, 13 and 14 again until the check prints `OK <id>` and the frames are correct.
16. Run the repository gate: `bun run typecheck && bun run test`.
17. Write the pull request body: `bun run pipeline tile-pr <id>`.
18. Complete the `## Why` paragraph in `dist/tiles/<id>/pr-body.md`.
19. Commit only `world/tiles/<id>/` with the message `feat(tile <id>): curate <neighbourhood>`.
20. Push the branch.
21. Open the pull request:
    `gh pr create --label tile --title "tile <id>: <neighbourhood>" --body-file dist/tiles/<id>/pr-body.md`.
22. Attach the iso frame and the walk frame to the pull request.
23. Monitor the checks: `gh pr checks <n> --watch`. Correct each red check.
24. Stop the game server that you started.

Notes on the steps:

- `new-tile` asks only the world host. It tries again after 20 s, then after 40 s, when the host answers HTTP 429.
- `new-tile` writes a starter file only when the file does not exist. The starter `tile.md` has headings and no facts.
- The starter `props.extra.json` has the suggested spawn points. Move them to the roads that fit the tile.
- The walk frame needs a point on a road with open ground to the south. The camera is about 25 m south of the walker.
- `shot` closes the Controls card before each capture. The default limit for each frame is 600 s.
- On a Mac, add `--gl metal` to `shot`. On a machine under load, add `--timeout 1200`.
- A frame is correct when no building floats or sinks, the roads continue at the tile edges, and the landmarks have a style.
- Never change other tiles, code or `world/style/**`.

## Rules for `overrides.json`

- Each building id and each road id is in `data/features/<id>.geojsonl`.
- Set `zone` when the default is wrong. A Newari core street that shows as suburban concrete is wrong.
- Set `defaultLevels` when the area is visibly taller or shorter than the default.
- Give `style`, `levels` and `roof` to the landmarks and to each building that looks wrong in the frames.
- Use `commercial_glass` only in the zones `commercial` and `old-core`. The check gives a warning in other zones.
- Remove a footprint only when one of these conditions is true:
  - The footprint is smaller than 6 m².
  - The centreline of a vehicle road crosses the footprint, and the road has no `covered`, `tunnel` or `layer` tag.
- The snapshot does not keep the `covered`, `tunnel` and `layer` tags. Read the tags of the road on openstreetmap.org before a removal.
- A footprint that only touches the edge of a carriageway stays. Give the reason in `tile.md` if the frame looks wrong.
- When buildings are in a mapped aerodrome and most footprints are outside it, do not use the zone `airport`.
  Set the zone for the houses and give `institutional` to each building in the aerodrome. See `world/tiles/x21_y16`.

## Rules for `props.extra.json`

Coordinates are tile-local metres. `y` is the terrain height minus 1300. The facts and the starter file give correct `y` values.

| Prop | Rule | Result of the check |
|---|---|---|
| Each prop | `x` and `z` are from 0 to 800 | Error |
| Each ground prop | `y` is not more than 0.3 m from the built terrain | Error |
| Each ground prop | The prop is not in a building footprint of the tile or of a neighbour | Error |
| `sign`, `awning` | `y` can also be the base of the building that carries it | - |
| `sign`, `awning` | The prop is 0.3 m to 0.6 m in front of a wall | Warning |
| `taxi_spawn`, `ped_spawn` | The prop is 1.2 m or more from each wall | Error |
| `shrine` | The prop is 2 m or more from each wall | Error |
| `shrine` | The prop is 4.5 m or more from each vehicle road centreline, and 1.5 m or more from the carriageway edge | Error |
| `prayer_flags` | The prop is 3 m or more from each vehicle road centreline | Error |
| `taxi_spawn` | The tile has 2 to 4 | Error. Warning when the tile has less than 150 m of vehicle road |
| `ped_spawn` | The tile has 6 to 10 | Error. Warning when the tile has less than 150 m of vehicle road |

- Put a shrine at each `amenity=place_of_worship` point that has no building. Move it off the road.
- Put signs and awnings along the busiest commercial street.
- Put prayer flags near stupas.
- Put the taxi spawn points on the widest road, on the left side of the direction of travel.
- Put the walker spawn points on footways and market streets.

## Rules for `tile.md`

Format:

- The first line is `# <id> - <name>`. A hyphen or a dash is permitted.
- Then write 3 to 6 fact bullets: what the place is, what people do there, and one sensory detail.
- Then write the section `## POIs`. Each line is `<feature id> - <name> - <one line>`.
- Then write the section `## Mission hooks`. Write 2 or 3 ideas of one line each, with tile-local coordinates.
- Write a coordinate pair as `(590, 44)` or as `(x 590, z 44)`. Each pair is in the tile.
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

- `ci / test` and `ci / tiles` are green. `ci / tiles` runs `pipeline check` on the changed tile.
- `bun run pipeline check <id>` prints `OK <id>`. Each warning that stays has a reason in `tile.md`.
- The iso frame and the walk frame are in the pull request.
- The body of the pull request is complete.
- After the merge, tick the tile in issue #208.
