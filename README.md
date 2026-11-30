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

`bun run perf` builds the game, serves the build and drives it in a real browser window with the GPU on, along one fixed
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
