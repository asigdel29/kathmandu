# Kathmandu

The Kathmandu Valley as an explorable world in the browser. Walk, ride and drive through Kathmandu, Lalitpur and Bhaktapur, built from open map data one 800 m tile at a time.

Status: early construction. The pipeline, runtime and world tiles are under active build. See `docs/contracts.md` for the coordinate frame, tile grid, artifact formats and art direction that every part of the project shares.

## How it is built

- Bulk layers (buildings, roads, water, land use) come from OpenStreetMap and are turned into per-tile 3D artifacts by a deterministic pipeline.
- Terrain comes from the AWS Terrain Tiles dataset.
- Landmarks are modelled by hand from photographs.
- The runtime is a Three.js application that streams tiles around the player.
- Every tile is curated in its own pull request. Continuous integration (`ci / test`, `ci / tiles`) builds, validates and screenshots the changed tile before it can merge.

## Measuring speed

`bun run perf` builds the game, serves the build and drives it in a real browser along the **valley route**, once on each
profile, and prints one table per profile with every figure against `apps/game/perf/budgets.json`.

| Profile | Window | Machine |
|---|---|---|
| desktop | 1920x1080 at DPR 2 | this Mac's GPU, no throttle |
| phone | 390x844 at DPR 2 | CPU 4x slower, Fast 4G (9 Mbps down, 1.5 Mbps up, 170 ms round trip) through CDP |

The route is about 60 s: load, put the controls card away, six 5 s Explore legs across the valley (Boudha, Bhaktapur,
Patan, Kirtipur, Swayambhu, Asan), the switch to Walk, 20 s walking in Asan, the switch back to Explore, 2 s still, the switch
to Drive and 4 s driving. The recorder logs every animation frame, every draw call and every long task, and the game
leaves user-timing marks (`ktm:*`) for its start-up stages and the time each tile's parse, dress, page, physics and props
steps take, and one mark (`ktm:late:<part>`) when each part that loads after the first frame is in; the table prints them as
seconds after the first frame, and the last of them is held to `lateS`. The street's creatures (`life`) and the hero's model
(`hero`) are marked and shown but not held: the creatures are made on the main thread after the parts that show, and the hero's model is made for the first Walk.

| Figure | Budget (owner target) |
|---|---|
| first frame of the city | 1.5 s desktop, 3 s phone |
| bytes before the first frame, gzip | 600 KB, of which core JS 250 KB |
| the late parts, after the first frame | every one in within 1 s (the street, the landmarks and search, the maps, the missions, the vehicles, Sail and Fly, the sky, the air traffic, the sound) |
| frame rate, Explore and Walk | 60 fps desktop (worst frame 33 ms), 30 fps phone |
| long tasks over 50 ms after the first frame | none |
| JS heap that survives a collection, after the route | 250 MB |
| switch to Walk, Explore, Drive | 100 ms each, no long task inside |
| loading screen painted | 100 ms after the navigation began, both profiles |
| start complete (screen gone, first view standing) | 2 s desktop, 5 s phone on a first visit; 0.5 s on a repeat visit |
| the 10 s after the hand-off | no tile of the first view arrives, no script is fetched, no frame over 50 ms |

The loading screen is plain HTML and CSS in `index.html`. It waits for the **start set**: the tiles of the first view at full detail (`src/world/startSet.ts`), every part that loads after the first frame, the heroes, the sky and the range, the street's props standing, every shader linked, every texture uploaded and the sound's pitches made. Then it fades in 300 ms (`ktm:handoff`, `ktm:loaded`), and the rest of the ring streams in. A service worker keeps the hashed files, and the print workers keep what they drew (WebP in IndexedDB, under the build id, about 55 MB for the start set; `?nostore` draws every print fresh), so a repeat visit reads the start set from the cache and decodes the prints instead of painting them; the pictures reach the page as pixels read back in the worker, not as bitmaps the main thread has to copy. `--no-repeat` leaves the repeat visit out; `--load-only` stops after the loading figures (and the repeat visit); with `--cpuprofile` it prints where the main thread went in each 400 ms of the load, and what ran in each long frame in the 10 s after the hand-off (`--repeat-profile` does the same for the repeat visit of a full route); `--world-cache <dir>` keeps what the bucket sent, so runs after the first do not ask it again (it rate-limits a run that repeats itself) and the internet is out of the figures; `--dist <dir>` serves a build that was kept, to measure two builds in turn. The repeat visit starts from the home view: the game saves where it was left on leaving the page, so the harness leaves through another page and clears the save first (a second visit measured from the end of a route is a different start).

`budgets.json` holds two sets per profile. `target` is the owner's budget above. `limit` is what the build must hold today:
`bun run perf -- --check` (the `ci / perf` job) exits 1 when a figure is past its `limit`, and prints which targets are
still not met. A limit only moves toward its target, in the pull request that earns it. On a software renderer (the CI
runner, `--ci`) the time, frame-rate, long-task and mode-switch figures are printed but not held, since they measure the
runner; the bytes and the heap are.

```sh
bun run perf                                     # both profiles, tables and the figures against the budgets
bun run perf -- --check --ci --headless          # what CI runs (a software renderer, a small window)
bun run perf -- --profile phone --label x --runs 3   # one profile, the median of three; keeps dist/perf/x-phone.{json,md}
bun run perf -- --vcompare dist/perf/before-desktop.json dist/perf/after-desktop.json
bun run perf -- --cpuprofile --profile desktop   # also prints where the main thread spends its time (top self time by function and file)
bun run perf -- --world-url https://.../         # tiles and manifest from the published bucket instead of dist/
bun run perf -- --root ../other-checkout         # measure another checkout with this route
```

### What is in the core chunk

A player's first frame (Explore, home view) is drawn from the renderer, the camera, the tile streamer and loader (with the
tile's LOD-1 variant), the paper look and the minimum HUD. Everything else is a chunk of its own, asked for once that frame is
out. A link that needs a part (a vehicle, a ride, a named place) loads it first; a test or a capture run loads every part first,
so its frames do not depend on timing. The parts: `late/driveKit` (vehicles, traffic, people, Drive), `late/ridesKit` (Sail,
Fly), `late/exploreKit` (landmarks, tour, search, Photo), `late/mapKit` (minimap, map), `late/streetKit` (props, street life,
boards, road names, Tihar strings, weather paper), `late/airKit`, `late/heroKit` (the hero's paper model), the sky and far
range, the audio, the missions, the paper heroes (`world/HeroLoader`), the far valley page (`world/FarField`), and the schema
library (`world/tileSchemas`, `world/manifestCheck`). Keys pressed before their part is up are kept (`Input.carry`), and
`PropsGate`, `HeroGate` and `FarGate` stand in for the parts the streamer and the camera ask things of in the meantime.

Two rules keep the first frame light: read the manifest with `readManifest` (no schema library), and do not import
`@ktm/schema` as a value from code the first frame runs (the vehicle names are in `@ktm/schema/vehicle-types`).

### The earlier route (`--route legacy`)

`bun run perf -- --route legacy` builds the game, serves the build and drives it in a real browser window with the GPU on, along one fixed
60 s route: load, 5 s standing behind the controls card, walk 20 s (W held, a short D tap every 3 s), pause 10 s, resume,
walk 20 s, stand 5 s. A recorder injected before the page loads logs every animation frame, every draw call and every long
task. It prints one table:

| Row | Meaning |
|---|---|
| bytes before the first frame, app / world tiles | bytes on the wire (scripts and styles gzipped, as a CDN would send them) of everything that had arrived when the city was first ready, split into the app's own files and the world's tiles |
| time to the first frame of the city | page start until the game reports ready (after its warm-up renders) |
| fps while walking | frames in which anything was drawn, per second, over the two walks |
| worst frame, frames over 33 ms | longest gap between frame callbacks while walking, and how many gaps exceed 33 ms |
| long tasks | main-thread tasks over 50 ms during the whole run (count and total) |
| fps on the pause screen, after it settles | draw rate over the pause window, ignoring its first 4 s (the game keeps drawing for 3 s while paper finishes rising) |
| JS heap at the end | used heap at the end of the route, and after two forced collections |

```sh
bun run perf -- --label before                  # measure this checkout; keeps dist/perf/before.{json,md}
bun run perf -- --label after --runs 3         # the median of three runs (one run is noisy on a busy machine)
bun run perf -- --compare dist/perf/before.json dist/perf/after.json
bun run perf -- --shot dist/perf/x14_y17.png    # the spec's 1920x1080 frame of x14_y17 (restart(); step(3.2)), no route; --shot-delay 3 lets the game run first
```

Options: `--root <repo>` measures another checkout (for example a worktree of `main`; it needs its own `bun install`),
`--world <dir>` points at the tiles and `manifest.json` (default `KTM_WORLD_DIR`, else `dist/`, else the one-tile fixture
world), `--runs 3` (median of several runs), `--median <files>` (median of kept runs, for runs taken in turn with another checkout), `--size 1280x720`, `--no-build`, `--headless`, `--verbose` (page console and failed requests). The route pins the weather, the date and the festival (`weather=clear&date=2026-02-01&tihar=0`) so it does not wait on the network or change with the day. The default
window is 1280x720 at device pixel ratio 1. Run on an otherwise idle machine and compare runs of the same machine only. It needs the Playwright browser (`bunx playwright install chromium`) and a window it may open.

### When the game draws

A running world draws every frame. The pause menu, the mission list and the map hold the world: nothing in it moves behind them (time, traffic, people, aircraft and wind stand still), the paper that was mid-rise gets 3 s to finish, and then nothing is drawn until the player does something (a key, a press, a drag, the wheel, a resize). A hidden tab draws nothing. The interface keeps ticking on a held screen, at once on input and otherwise four times a second. The camera is not part of the held world: any camera input (Explore pan, turn, zoom, tilt, the glide that coasts on after a drag, a fly-to, Walk) counts as a change and keeps the screen drawing every frame until the camera has come to rest.

## Data and credits

- Map data © OpenStreetMap contributors, available under the Open Database License (ODbL). https://www.openstreetmap.org/copyright
- Building footprints also from Overture Maps (ODbL and CDLA-Permissive-2.0, https://docs.overturemaps.org/attribution/) and Google Open Buildings v3 (CC BY 4.0, https://sites.research.google/gr/open-buildings/).
- Terrain data: Mapzen Terrain Tiles, hosted by AWS Open Data. https://registry.opendata.aws/terrain-tiles/

## License

Code in this repository is released under the MIT License. World data derived from OpenStreetMap remains under ODbL.
