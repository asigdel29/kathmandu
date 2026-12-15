# Runbook: curate one tile

Scope: one content tile, one PR. Allowed paths: `world/tiles/<id>/**` only. Read `docs/contracts.md` sections 2, 5,
7 and 9 first (grid, artifact formats, art direction, commit rules). The backlog is issue #208.

## Steps

1. Branch: `git switch -c tile/<id> origin/main`. Then `bun install --frozen-lockfile`.
2. Inputs: `export WORLD_BASE_URL=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/` and
   `bun run pipeline fetch-inputs <id>`. `mkdir -p dist`.
3. Baseline:
   - `bun run pipeline build <id> && bun run pipeline validate <id>`.
   - Start `bun run dev --port 51xx &`. If the app needs a local manifest:
     `WORLD_BASE_URL=http://localhost:51xx/world/ bun run pipeline manifest` and
     `ln -s ../../../dist apps/game/public/world` if the link is missing.
   - `bun run pipeline shot <id> --views iso,street --base http://localhost:51xx`. Look at both images.
4. Look at the real place:
   - The tile centre is in `data/partition-summary.json` (`tiles.<id>`); open it on openstreetmap.org.
   - Read the POI names: `grep '"poi":true' data/features/<id>.geojsonl`.
   - Find 2-3 facts about the neighbourhood that you can verify.
5. Curate, in `world/tiles/<id>/` only:
   - `overrides.json`: set `zone` if the default is wrong (a Newari core street drawn as suburban concrete is
     wrong); set `defaultLevels` if the area is visibly taller or shorter; per-building `style`, `levels`, `roof`
     for landmarks and anything that looks wrong in the shots; `remove` for footprints that are clear data errors
     (a building drawn across a road).
   - `props.extra.json`: shrines at `amenity=place_of_worship` POIs without a building; `sign` and `awning` along
     the busiest commercial street; `prayer_flags` near stupas; `taxi_spawn` at 2-4 road-side points on the widest
     road; `ped_spawn` at 6-10 points on footways and market streets. Coordinates are tile-local metres;
     `y` = terrain height - 1300 (compute it from `height.f32` with `heightAt`, or read the HUD standing there).
   - `tile.md`: `# <id> — <neighbourhood>`; 3-6 facts (what it is, what people do there, one sensory detail);
     `## POIs` (`<osm id> — <name> — <one line>`); `## Mission hooks` (2-3 one-line ideas with tile-local
     coordinates). Devanagari names are fine; add the romanised name in parentheses. No invented history: if you
     are not sure, say less.
6. Rebuild, validate, re-shoot. Repeat until `validate` prints `OK <id>`, the street shot has no floating or sunken
   buildings, roads are continuous at the tile edges in the iso shot, and landmarks are styled.
7. Commit (`feat(tile <id>): curate <neighbourhood>`), push, then
   `gh pr create --label tile --title "tile <id>: <neighbourhood>" --body-file <body>` with the sections in
   `CONTINUE.md` section 4. Attach the iso and street shots to the PR. `gh pr checks <n> --watch`; fix red checks.
8. Stop the dev server you started. Never touch other tiles, code or `world/style/**`.

## Definition of done (checked in review)

- `ci / test` and `ci / tiles` green; the two shots in the PR.
- Every id in `overrides.json` exists in the features file.
- `tile.md` has the three sections. The PR body is complete.
- Tick the tile in issue #208 after the merge.
