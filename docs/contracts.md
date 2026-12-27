# World contracts

Every package, tile and landmark follows these rules. A change to a contract is its own reviewed change, never part of a tile or landmark change.

## 1. Coordinate frame

- WGS84 lon/lat in; local metric frame out. Projection: equirectangular tangent plane at `ORIGIN = (lon 85.37, lat 27.70)` with meters-per-degree evaluated once at the origin latitude (formulas in `packages/geo/src/projection.ts`). One function. Every package imports it. Nobody re-implements it.
- Three.js world axes: **X = east (m)**, **Y = up (m, elevation − 1300)**, **Z = −north (m)** (right-handed, Y-up).
- Elevation reference: `BASE_ELEVATION_M = 1300`. Valley floor is at Y ≈ −20…+100; Shivapuri peak ≈ +1430.
- Kathmandu drives on the **left**. Traffic lanes are offset to the left of the direction of travel.

## 2. Tile grid

- `TILE_SIZE_M = 800`. Grid anchored at the bbox SW corner. Column `i` counts east from 0, row `j` counts north from 0. Expected grid: **45 columns × 34 rows = 1,530 cells** (pinned by the grid tests).
- Tile id: `x{ii}_y{jj}` zero-padded, e.g. `x14_y17` (Kathmandu Durbar Square), `x12_y18` (Swayambhunath), `x21_y19` (Boudhanath).
- A cell is `content` if it has ≥ 5 buildings or ≥ 3 road segments, else `terrain` (built automatically, no curation). Expect ~900–1,100 content cells; the exact number comes from `data/partition-summary.json`.
- **Tile-local coordinates:** every tile artifact is authored relative to the tile's corner with minimum X and minimum Z (north-west corner in world space): `local = world − tileOrigin`, so local x and z are in `[0, 800)`. The runtime places each tile at `tileOrigin`.
- Features are assigned to the tile containing their centroid (buildings, POIs) or split at tile borders (roads, water, landuse). Border split points are computed by one shared function so both tiles get bit-identical coordinates.

## 3. Repository layout

```
kathmandu/
  package.json  bun.lock  tsconfig.base.json  vitest.workspace.ts
  .github/workflows/ci.yml       # PR gate: test + build/validate/shoot changed tiles
  .github/workflows/publish.yml  # main: build changed tiles → R2, regenerate manifest
  .github/workflows/app.yml      # main: build apps/game → Cloudflare Pages
  packages/geo/                  # @ktm/geo — constants, projection, grid (zero deps)
  packages/schema/               # @ktm/schema — zod schemas for every JSON contract
  packages/pipeline/             # @ktm/pipeline — bun CLI: ingest, partition, terrain, build, validate, shot, manifest, upload
  packages/heroes/               # @ktm/heroes — Blender runner + shared bpy helpers
  apps/game/                     # Vite + Three.js runtime
  world/                         # DATA IN GIT (small, reviewable)
    style/zones.geojson  style/building-styles.json  style/palette.json
    tiles/<id>/overrides.json  tiles/<id>/props.extra.json  tiles/<id>/tile.md
    heroes/<slug>/hero.json  heroes/<slug>/build.py  heroes/<slug>/README.md
    missions/<id>.json
  docs/contracts.md  docs/style-guide.md  docs/runbooks/{tile-worker,hero-worker,dot-review,gamedev}.md
  data/                          # gitignored caches: raw OSM, terrarium PNGs, per-tile features/terrain
  dist/                          # gitignored build outputs: tiles/, heroes/, shots/, manifest.json
```

## 4. Data vs artifacts

| Lives in git | Built by CI / workers, stored on R2 (`https://world.<r2-public-host>/`) |
|---|---|
| `world/**` JSON + Markdown, Blender `build.py` scripts, pipeline + runtime code | `tiles/<id>/<inputsHash>/{terrain.glb,buildings.glb,roads.glb,water.glb,height.f32,props.json,nav.json,meta.json}` and, when the tile has any, `{shops.json,stops.json,labels.json}` |
| `world/heroes/<slug>/hero.json` (includes `model.sha256`) | `heroes/<slug>/<sha256>/model.glb` |
| nothing binary > 100 KB | `data/v1/features/<id>.geojsonl`, `data/v1/terrain/<id>.f32`, `data/v1/signage/<id>.json` (pipeline inputs so CI and workers never re-ingest the whole valley) |
| — | `manifest.json` (no-cache; points at hashed, immutable tile paths), `shots/<pr>/<id>-<view>.png` |

`inputsHash = sha256(features.geojsonl + terrain.f32 + overrides.json + props.extra.json + data/signage/<id>.json when present + PIPELINE_VERSION)`.

## 5. Tile artifact formats

- `terrain.glb`: 65×65 vertex grid (12.5 m spacing), indexed triangles, `COLOR_0` landcover tint. ≤ 8,192 triangles.
- `height.f32`: 65×65 little-endian Float32, row-major, rows from **north to south** (local z increasing), columns west→east, meters above sea level. 16,900 bytes.
- `buildings.glb`: one mesh, primitive 0 = walls, primitive 1 = roofs. Attributes `POSITION`, `NORMAL`, `TEXCOORD_0` (u = meters along facade, v = meters up), `_STYLE` (float32 scalar, style index from `world/style/building-styles.json`) and, since `PIPELINE_VERSION` 5, `_GRADE` (unsigned byte, index into `BUILDING_GRADES` of `@ktm/schema`: `osm`, `real`, `core`, `tall`, `detected`, `infill`; the same value on every vertex of one building). Buildings' base Y is baked in (no runtime terrain sampling). Budget ≤ 600k triangles, ≤ 12 MB before compression (8 MB before the footprint merge, see section 8).
- `_STYLE` index 8 is `tile_roof` (`#6b3b2e`), used only on the roof slopes of gabled buildings: `overrides.buildings[id].roof === 'pitched'`, or a `*-core` zone with ≤ 6 footprint vertices and footprint/OBB fill > 0.8 (`roof: 'flat'` forces flat). Ridge along the OBB long axis, 0.35 × short side above the wall top; gable walls keep the facade style.
- `roads.glb`: primitives grouped by material `asphalt | unpaved | path`. `TEXCOORD_0` u = meters along road, v ∈ [0,1] across. Budget ≤ 120k triangles.
- `water.glb`: flat polygons at terrain min − 0.5 m.
- `props.json`: `{ "props": [{ "type": "streetlight|tree|water_tank|rebar|powerpole|wires|shrine|sign|awning|billboard|prayer_flags|shutter|banner|transformer|rooftop_clutter|parapet_pots|parked_bike|vendor_cart|rubbish_pile|puddle|taxi_spawn|ped_spawn", "x": 0, "y": 0, "z": 0, "rotY": 0, "scale": 1 }] }` — tile-local coords, Y absolute (elevation − 1300). `rotY` is a heading: the prop's local +Z points along `(sin rotY, cos rotY)`. `wires` also carries an optional `pitch` (radians, slope about local X) and a `scale` that stretches only along Z (span length / 40 m). Drawn as printed paper cards by `apps/game/src/paper/props/` (procedural, no model files; trees are three species of five seeded variants; each kind has 2-5 variants; `wires` are not drawn: thin lines are banned and poles carry printed insulators). Props are instanced only within ~90 m of the camera focus.
- `nav.json`: `{ "nodes": [{ "id": "n_<cmX>_<cmZ>", "x", "y", "z", "border": bool }], "edges": [{ "from", "to", "lanes", "oneway", "speed", "cls", "width" }] }`. Node ids are **world** coordinates quantised to 1 cm, so the same physical point has the same id in both tiles. Runtime stitches tiles by id. Vehicle roads (`ROAD_SPEC[...].vehicle`) carry `lanes >= 1`; pedestrian-only ways (`footway | path | pedestrian | steps`) are also exported, with `lanes: 0`, `speed: 5` and `width` from `ROAD_SPEC` (since `PIPELINE_VERSION` 4). Vehicles must skip any edge with `lanes === 0` or a foot class (`isDrivable` in `apps/game/src/traffic/NavGraph.ts`); pedestrians walk both. `track` is not exported.
- `meta.json`: validated by `TileMeta` schema.
- `shops.json`, `stops.json`, `labels.json` (since `PIPELINE_VERSION` 7; each is written only when it has entries, and the runtime treats a missing file as none): the printed words, cut from OpenStreetMap by `bun run pipeline signage` into `data/signage/<id>.json` (a pipeline input, uploaded to and fetched from `data/v1/signage/` like the other inputs, and part of `inputsHash` when present) and placed by the tile build. Tile-local coordinates, Y absolute (elevation − 1300), validated by `ShopsFile`, `StopsFile`, `LabelsFile` of `@ktm/schema`.
  - `shops.json`: `{ "boards": [{ id, x, y, z, rotY, w, h, colour 0..4, kind food|pharmacy|bank|craft|general, name?, nameNe? }] }`. One board per shop with a name (`shop=*`, `craft=*`, `amenity=cafe|restaurant|pharmacy|bank`), hung flush on the ground-floor band (bottom at 3.04 m) of the nearest facade within 14 m, at most one per 6 m of frontage (shops with both a Latin and a Devanagari name first). `rotY` is the facade's outward heading. Text only: names, never logos. Unnamed shops keep the blank `sign` prop. A board replaces the blank `sign` prop within `w/2 + 1.1` m of it.
  - `stops.json`: `{ "stops": [{ id, x, y, z, rotY, name?, nameNe?, refs: string[] }] }`, from `highway=bus_stop` and `public_transport=platform`; `refs` are the route numbers of the bus routes (`route=bus`) that list the stop, or a stop position within 30 m of it, sorted, at most 12 of at most 6 characters. When the tile has a `transit.json` (section 14) its route stops are poles too: a route stop within 12 m of a mapped stop adds the route's `ref` to that disc, and one with no pole beside it gets a pole (named as the route names it), so the stops the bus route activity runs to are the stops that show a number. Both read the extract through one OPL parser (`transit/opl.ts`).
  - `labels.json`: `{ "places": [{ id, x, z, rank city|town|suburb|tole|hamlet, name?, nameNe? }], "roads": [{ id, cls trunk|primary|secondary, name?, nameNe?, pts: [x, z][] }] }`. Places are `place=*` nodes (neighbourhood names), thinned to one within 160 m; roads are the named primary, secondary and trunk ways clipped to the tile. Place tags lie flat over the roofs and show only when the camera is high; road names are drawn on the HUD, never on the page.
- Hero: `hero.json` validated by `Hero` schema; model is authored in meters, +Y up, origin at ground level at the landmark's anchor lat/lon, facing +Z = south before `rotationDeg` is applied (rotation is about Y, degrees clockwise seen from above).
- Hero placement at runtime: `manifest.heroes[<slug>]` = `{ tile, url, sha256, lat, lon, rotationDeg, scale }` (copied from `hero.json`). Once `tile` is loaded, the runtime fetches `<world base>heroes/<slug>/<sha256>/model.glb` and places it at `lonLatToLocal(lon, lat)`, Y = terrain height there − `BASE_ELEVATION_M`, `rotation.y = −rotationDeg·π/180`, uniform `scale`. A missing model logs one warning and is skipped. `?hero=<slug>` starts the player 60 m south of the anchor. The contour cards stop at the roads that cars drive on, except on and about a hero's footprint, where they stay as the landmark was set out on them. A hero whose `hero.json` has `ground: "smooth"` gets no card there at all; the manifest entry carries the key, the recipe (`paper.json`) never does. The roads come from the road mask, which `manifest.roadFlat` names as `{ hash, blocks }`: one file `roadflat/<hash>/<bx>_<by>.bin` for each block of 8 x 8 tiles with a car road (`bx` is the tile's column over 8, `by` its row over 8), and `blocks` lists them with spaces between, so no missing file is asked for. A file is the four bytes `KRF1`, the number of entries (two bytes, low first), then for each tile with a road one entry of its column, its row (one byte each) and 67 rows of 9 bytes (the tile's 12.5 m grid points and one ring around them, from the north, one bit each from the west, bit 0 first). Each row is stored as its XOR with the row above. A full tile that is ready waits at most 2 s for its block, then prints without it and prints again when the block is there. Without the key, or when a file cannot be read, no card is taken away, and no error reaches the player.

**Compressed geometry and delivery (since `PIPELINE_VERSION` 8).** Every tile `.glb` is written with `KHR_mesh_quantization` (Int16 `POSITION`, 14 bits over the mesh bounds, undone by the node transform) and `EXT_meshopt_compression`, which is **required**: a reader needs a meshopt decoder (the game registers `MeshoptDecoder` in `TileLoader`; the pipeline's `validate` and tests read through `readGlb` in `packages/pipeline/src/gltf/io.ts`). Normals are stored as 8-bit octahedral vectors; UVs, which are lengths in metres, are rounded to 1/64 m (`snapUv`); vertices are not reordered, so the order the builder wrote is the order the game reads. Every object under `tiles/<id>/<inputsHash>/` is uploaded gzipped with `Content-Encoding: gzip` and its own `Content-Type` (`model/gltf-binary`, `application/json`, `application/octet-stream`), so the browser decodes it and the bytes on the wire are the gzip. Check with `curl -sI -H 'Accept-Encoding: gzip' <object url>`. A change of format bumps `PIPELINE_VERSION`, which is part of `inputsHash`, so it lands under new paths and `skipIfExists` cannot keep the old files; older objects may stay, the manifest decides what players see. A tile also has a LOD-1 variant of its buildings under a hash of its own (`tiles/<id>/<lod1>/lod1/buildings.glb`, section 10), which changes no full tile path.

## 6. Ownership and merge rules

- A tile change may touch only `world/tiles/<its id>/**`. A landmark change may touch only `world/heroes/<its slug>/**`. CI fails any PR labelled `tile` or `hero` that touches other paths.
- Code changes (runtime, pipeline, art assets) are reviewed before merge and may touch any path.
- `main` is protected: required checks `ci / test` and `ci / tiles`; squash merge; linear history; no force-push. Branch names: `kathmandu/<change-id>`.
- One PR per tile or landmark. PR title names the tile or landmark. PR body: `## Why`, `## What`, `## How to Review`, `## Test Evidence`, and nothing after.

## 7. Art direction: a pop-up paper diorama

The look is set by `docs/paper-spec.md`, the project's paper spec (brief, palette, light, lens, ground, layout,
motion, life, structure types, sound, banned list, QA frames). It replaces the realistic target this section used to
describe; change the look only through a reviewed PR to that file that says why.

- **Code:** one look, `LookMode = 'paper'` (`apps/game/src/paper/`): `WebGLRenderer` with shadow maps, the paper kit's
  light rig and lens (`PaperPost`), the spec's four moods blended by the game clock (`paper/moods.ts`). The paper
  kit is vendored unchanged in `apps/game/src/paper/lib/` (MIT, `docs/credits.md`); every outline and print is
  designed for this valley.
- **Camera:** the diorama follow camera (`camera/FollowCamera.ts`): vertical FOV 28°, pitch 46° (wheel 40–54°),
  36 m from the look-at point, spring lag 0.4 s, on foot and driving alike; `view=iso` is pitch 54°; `view=street`
  is a debug flag only. The frame's top edge stays at least 20° below the horizon at every zoom.
- **Review:** every `paper` PR attaches the spec's QA frames its scope touches, captured deterministically through
  `window.__papercraft` (`restart(); step(T)`) at 1920x1080 and measured (`docs/runbooks/look.md`).
- **Density rules** (pipeline defaults, deterministic from `hash01(feature id + role)`; `packages/pipeline/src/build/props.ts`): on commercial roads (within 15 m of trunk/primary/secondary/tertiary, and every road of a `*-core` zone) a `sign` every 4–6 m along the ground floor, alternating 0.1 / 0.6 m from the wall, an `awning` on 60 % and a `shutter` on 40 % of ground-floor units, clusters of 3–8 `parked_bike` every 25 m at the kerb; in `*-core` zones a `banner` across the street every 40 m and a `vendor_cart` every 60 m; a `powerpole` every 35 m on every vehicle road with a `wires` bundle between neighbours and a `transformer` on every 6th pole; on flat roofs a water tank on 70 % of RCC roofs (second tank on 20 %), `rebar` on 100 % of `rcc_unfinished`, `rooftop_clutter` on 50 %, `parapet_pots` on 25 %; a `rubbish_pile` every 80 m on residential roads, a `tree` every 30 m on residential roads 6 m wide or more, 2 `puddle` per 100 m on unpaved roads; streetlights every 30 m on tertiary and above; prayer flags within 150 m of a stupa hero; marigold garlands at shrines. A tile carries fewer than 6,000 props: over the limit the builder thins signs, awnings, shutters, bikes, roof clutter, pots, rubbish and carts by a common fraction, and `validate` rejects 6,000 or more.

**Hard review criteria (the spec's BANNED line).** A PR that shows any of these in a review frame is sent back:
every fake-paper tell in the paper look's ban list (gloss or sheen, plastic or felt surfaces, sticker halos, even
pale rims, knife-thin edge-on cards, flat vector fills, stamped clones, straight ground edges, grey shadows, colour
fog over the frame), plus PBR specular or reflections, bloom, screen-space reflections, film grain, chromatic
aberration, a horizon or sky in frame, grey or black shadows, GLB sculpted models for anything the camera sees,
photo textures, saturated video-game green, white paper, sticker halos, stamped clones (4–6 seeded variants per
kind, twins 3+ widths apart), brand logos, or any signboard lettering that is not a name taken from OpenStreetMap (shop boards, stop discs and place tags print public map names as paper, `docs/credits.md`).

## 8. Budgets

| Metric | Budget |
|---|---|
| Frame time | ≤ 16.6 ms on M-series Mac at 1440p; ≤ 33 ms on a 2020 Intel laptop at 1080p |
| Loaded tiles | 3×3 full (buildings+roads+props+walk walls), 7×7 terrain+buildings, 11×11 terrain only |
| Per-tile download | ≤ 3 MB buildings on the wire (meshopt-compressed and gzipped, section 5), ≤ 1 MB roads |
| Buildings per tile | ≤ 8,000 footprints (`validate` fails above it). Added with the footprint merge (section 10): the densest tile, x14_y17, holds about 6,500 footprints against about 1,000 from OpenStreetMap alone; 8,000 leaves about 20 % headroom, and the `buildings.glb` byte limit rose from 8 MB to 12 MB with it (section 5) |
| Draw calls | ≤ 400 per frame (one mesh per tile per layer; props instanced; the printed words add one per board colour, stop and tag pool, about 20) |
| Printed words | ≤ 1.5 ms per frame at 1440p for boards, stops, tags and road names; one text atlas per tile, built within a CPU budget per frame, the nearest 6 kept |
| Hero models | Tier A ≤ 150k tris, Tier B ≤ 60k, Tier C ≤ 25k, textures ≤ 2048² KTX2 |
| Time to first frame | ≤ 6 s on 50 Mbit/s |

## 9. Commit and PR rules

- `git config user.name "Anubhav Sigdel"`, `git config user.email "64096825+asigdel29@users.noreply.github.com"` in every worktree.
- Commit messages and PR bodies describe the change itself. No trailers and no footers. No personal details: no email other than the commit address above, no local machine path, no employer name.
- Conventional Commits: `feat(tile x14_y17): curate Basantapur`, `feat(hero swayambhunath): model stupa`, `fix(pipeline): ...`.
- Never rebase or force-push a pushed branch; merge `main` into the branch instead.
- Commit only inside the allowed paths of the change.

---

## 10. Data snapshot

- OpenStreetMap extract: Geofabrik `asia/nepal-latest.osm.pbf`, `Last-Modified: Tue, 24 Nov 2026 23:41:27 GMT` (415,185,155 bytes), downloaded 2026-11-26.
- Ingest (`bun run pipeline ingest`, osmium 1.19.1): `features: 1149194` in `data/raw/valley.geojsonl`.
- Footprint merge (`bun run pipeline fetch-inputs --buildings`, then `bun run pipeline ingest`): OpenStreetMap first; Overture Maps `building` theme, release 2026-11-18.0 (ODbL / CDLA-Permissive-2.0 per record), added when no OpenStreetMap footprint overlaps it at IoU ≥ 0.3 (or covers half of it); Google Open Buildings v3 (CC BY 4.0, S2 level-6 cell `39eb`), added likewise against the merged set, 12–900 m² only. Added footprints are snapped to 0.5 m, simplified, and dropped under 8 m². Each building carries a `grade`: `tall` (known height over 20 m), `real` (height or storeys known), `core` (inside a historic-core zone circle), `detected` (Open Buildings), `infill` (Overture only), `osm` (the rest of OpenStreetMap). Sources, sizes and sha256 are recorded in `data/raw/buildings-manifest.json`; counts are in `data/partition-summary.json` (`buildings`, `buildingsByGrade`).
- Partition (`bun run pipeline partition`): `tiles with features: 1530 / 1530`, `content tiles: 1419` (111 terrain tiles).
- World base URL: `WORLD_BASE_URL=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/` (bucket `kathmandu-world`; tiles under `tiles/<id>/<inputsHash>/`, inputs under `data/v1/`, manifest at `manifest.json`).
- Compact manifest (`manifest.v2.json`, `packages/schema/src/manifestCompact.ts`): the same facts as `manifest.json` in fewer bytes. `bun run pipeline manifest` writes both files, and `upload --manifest` publishes both. `version` is 2. The `tiles` value holds columns in the order of `ids`: `ids` (tile ids with spaces between them), `zones`, `zone` and `kind` (one digit for each tile), `buildings`, and `hashes` (base64 of 64 bytes for each tile: the hash, then the `lod1` hash, or zeros). `of` is the SHA-256 of the bytes of the `manifest.json` from the same build. All other keys are those of `manifest.json`. The game reads `manifest.v2.json` first. It reads `manifest.json` when the host has no compact file or the file cannot be read. `manifest.json` keeps its format for older clients and for `manifest --merge`. Do not publish `manifest.json` without `manifest.v2.json`: the game would read the older of the two. `validate-all` and the release smoke check fail when `of` does not agree. The game does not check `of`.
- Tile file requests (`apps/game/src/world/tileFetch.ts`): at most 12 are open at one time. A network error, a cut body, 408, 429 and 5xx are tried again, 6 tries in all, with a wait that doubles from 500 ms and has a random part. A `Retry-After` that the page can read is the shortest wait (60 s at most). A request with an answer and no data for 30 s is cut and counts as a failure. A request with no answer can wait in the browser's own queue (6 at a time over HTTP/1.1), so it is cut only when no tile request got a byte for 30 s. A tile or far sheet that still did not come is asked for again 30 to 60 s later, and at once when the browser says that it is online. The loader asks for an optional file (`water.glb`, `places.json`, `transit.json`, `shops.json`, `stops.json`, `labels.json`) only when `meta.json` `bytes` lists it, or has no list.
- LOD-1 variant of a tile (`bun run pipeline lod1 <id>`): a light `buildings.glb` of block masses, the one file a first frame needs beyond the tile's ground. Listed in the manifest as `tiles.<id>.lod1` (a sha256; optional, and a tile without it is drawn from its full files as before), published as `tiles/<id>/<lod1>/lod1/buildings.glb` under a hash of its own, `lod1 = sha256("lod1:" + LOD1_VERSION + ":" + inputsHash)`, with `LOD1_VERSION` in `packages/geo/src/constants.ts`. It is gzipped like every tile object (section 5). A full tile's hash and files do not move with it, so a published world gets its variants by uploading those files alone (`bun run pipeline upload --lod1 <id> ...`, then `manifest`).
  - Content: one block per building (position, normal and `_STYLE` per vertex; no UVs, no `_GRADE`, positions 12-bit over the mesh's bounds, no props or nav). Outlines are simplified (2 m tolerance, at most 6 corners alone, 32 in a merged block), courtyards are filled, buildings of one style, lid colour and eave height to the metre are united where they touch, a footprint under 40 m² is left out, a gabled building is a flat lid halfway up its roof printed as tile. Same primitive names as the full file (`walls`, `roofs`), so the page reads its footprints from it unchanged. The tile's ground page is not repeated: the game takes `meta.json`, `height.f32`, `terrain.glb`, `roads.glb` and `water.glb` from the full tile's own path, so a variant draws without any of the full tile's building, prop, nav or word files.
  - Size: about 60 to 105 KB for the variant, 130 to 180 KB with the ground files above (three tiles of the old core and its suburbs), against 0.8 to 1.2 MB for the full tile's first frame.
  - Build: `bun run pipeline build <id>` writes `dist/tiles/<id>/lod1/{buildings.glb,lod1.json}` with every full build. `bun run pipeline lod1 <id> ...` builds only the variant when the full build in `dist/tiles/<id>` was made from today's inputs (same `inputsHash`, nothing of the full tile read or rewritten) and the full tile first when it was not. `manifest` lists a variant only when its `lod1.json` was made from the build's current inputs and this `LOD1_VERSION`.
  - Runtime (`TileLoader`, `TileStreamer`): a player's first frame is drawn from the variant of the tile under the view (plain card walls under printed roofs, standing, on the tile's own printed page); the ring's variants follow, then the full tiles nearest first, each replacing its variant and rising (docs/paper-spec.md, MOTION). The far ring (detail 1) draws from variants too. A test or capture run, and a tile with no `lod1`, wait for the full tile as before.
- App: Cloudflare Pages project `kathmandu`, https://kathmandu-9av.pages.dev (custom domain later).
- Far range (`bun run pipeline range`, then `bun run pipeline upload --range`; `upload --manifest` also publishes it when `dist/range` is built): `data/v1/range/range.bin.gz` is the gzip (level 9) of the KRNG file described in `packages/geo/src/range.ts`: two rings of Int16 heights, 157 x 157 samples at 500 m and 131 x 121 at 1.5 km (90 km west, 105 km east, 60 km south, 120 km north), stored as differences. `data/v1/range/peaks.json` is `{version: 1, peaks: [...]}`, the curated OpenStreetMap `natural=peak` nodes (`packages/pipeline/src/range/peaks.ts`) with English and Devanagari names, elevation, and position in world metres. Sources: Terrain: Mapzen/AWS Terrain Tiles (terrarium, zoom 9 and 8, https://registry.opendata.aws/terrain-tiles/); peaks: OpenStreetMap natural=peak nodes from the Geofabrik Nepal extract (`asia/nepal-latest.osm.pbf`), read with osmium. Both objects are fixed keys, not hash-addressed, and are cached for an hour.

## 11. Verified orientations

- **Rapier heightfield** (`apps/game/src/physics/Physics.ts`): Rapier's heightfield matrix is column-major with rows along local Z and columns along local X, so `heights[c * 65 + r] = height[r * 65 + c]` (r = `height.f32` row, north→south / local z increasing; c = column, west→east), scale `(800, 1, 800)`, collider translated to the tile centre. Verified 2026-11-26 in the browser on `x12_y18` (Swayambhu hill): downward ray casts match `height.f32` to 0.000 m at six asymmetric points (the swapped layout would be off by up to 33.1 m), and the character walked 173 m uphill toward the summit (north-west), climbing 75.7 m with its centre 0.87–1.05 m above the sampled ground (capsule half-height 0.9 m): it neither floats nor sinks.

- **Walking** (`apps/game/src/physics/walker.ts`, `walls.ts`): the hero on foot is a circle of radius 0.35 m on the terrain heightfield, stopped by the building outlines as 2D wall segments with a height span (a triangle of a building mesh with a near-horizontal normal, \|n.y\| < 0.3, is a wall), bucketed in a 6 m grid per tile and per hero. Streets of the nav graph cut the walls they cross; a hero set down where he is shut in (no way past the walls to a place 15 m away) walks through them until he is out. No physics engine is involved; Rapier is loaded on demand for vehicles only (`PhysicsHost`, see `docs/vehicles.md`).

## 12. Missions

- **Files.** One mission per file, `world/missions/<id>.json`, schema `Mission` in `packages/schema/src/world.ts`. The file name must equal the `id`. Coordinates are world x,z (section 1), not tile-local; write them with `bun run pipeline latlon <lat> <lon>` or `bun run pipeline latlon --tile <id> <localX> <localZ>`, which print world x,z, the tile id and the tile-local position.
- **Delivery to the runtime.** The app bundles every `world/missions/*.json` at build time (`import.meta.glob` in `apps/game/src/missions/catalog.ts`), as it does `world/vehicles.json`. There is no `missions` entry in `manifest.json` and nothing to fetch; a mission change ships with the next app deploy, not with a tile publish. The catalog throws at startup on a file that fails the schema or whose name does not match its id; `apps/game/src/missions/missions.test.ts` runs the same checks in CI.
- **State machine** (`apps/game/src/missions/fsm.ts`): `idle -> active(step i) -> done | failed`. `failed` is `timeout` (elapsed time over `timeLimitS`) or `abandoned`. Step completion, all inside `radius` of the step's x,z on the XZ plane: `goto` on entry; `pickup` and `dropoff` at or below 2 m/s; `photo` on an `F` press; `wait` after `waitS` seconds inside without leaving. A step with a `window` (game clock hours, `fromH` inclusive, `toH` exclusive, wraps past midnight) completes only inside it.
- **Controls.** `J` opens and closes the mission list; a number key accepts (1-9, 0 for the tenth); `Backspace` in the list abandons the active mission; `F` takes a photo.
- **Markers.** Marigold `#f2a81d` billboard pins (constant screen size, drawn over buildings) above the current step and, dimmer, the next one, with a ground ring the size of the step radius. The HUD shows the mission title, step number, time left, the step text and the distance to the target.
- **Debug.** `?mission=<id>` spawns at the mission start (on its tile, in a taxi for `taxi` missions and a motorbike for `delivery` and `race`, on foot otherwise) and accepts the mission once the world is ready; `tile=`, `x=`/`z=` and `vehicle=` still override. `window.__ktmDebug.mission` reports `{ id, status, step, markers }`.

## 13. People: paper puppets

- **No model files.** The hero, the pedestrians and the drivers are built in code from printed cards on hinges (`apps/game/src/paper/figures.ts` draws the parts, `puppet.ts` builds and poses them); nothing under `apps/game/public/` is loaded for them, and there is no animation clip.
- **Kinds.** `hero` (daura-suruwal, a dhaka topi, a shoulder bag), `kurta` (a man in a kurta and a shawl), `jeans` (a youth in jeans and a jacket), `school` (a schoolgirl in uniform with a bag), `sari` (a woman in a sari), and `rider` (a helmet, for motorbikes). Pedestrians use the four people kinds by `id % 4` (`people/PedFigures.ts`); drivers of cars are busts of `kurta`, `jeans` or `sari`, chosen by car id.
- **Frame.** Metres at the hero's 1.7 m. The group's origin is on the ground under the feet, the figure faces +Z at yaw 0 (same convention as `Character.heading`: forward = (sin h, cos h)), and the owner yaws the group to turn. Each person's height is the kind's factor (school 0.78, sari 0.93, kurta 0.99, jeans 1.02) with at most 4 % seeded variation.
- **Construction.** 16-18 named cards per figure: a front and a side card for the torso, head, topi, each arm, each leg and the bag, the back of each print on the card's other face. Parts that overlap sit in their own layers, side cards stand behind their front cards (shallow and lower than the front card's top), limbs hang beside the body from hip and shoulder pivots, and the legs lie a layer behind the hem, deeper than the hem's overlap times the sine of the widest swing. `__papercraft.clips()` poses the hero idle, through two stride cycles, in the jump and seated and lists any pair of cards cutting into each other (empty is the rule; `puppet.test.ts` checks every kind).
- **Gait from distance.** `puppet.phase` advances by `moved / stride x pi` where `moved` is the ground really covered after collision; time only eases the walking amount (16 /s). A standing person stands still. The leg angle follows `paper/gait.ts`: linear in distance while a foot is down, so a planted foot stays put on the page. The stride is the person's own and never wider than the legs can swing (35 degrees at full size). Pedestrians start at a stride phase from their id, so a crowd never marches in step.
- **Poses.** `setSeat('car' | 'bike')`: legs fold forward on their hips (astride on a bike), the arms go forward to the wheel, and the torso is lifted clear of the legs' plane; hinge rotations only, no scaling. `setAir(0..1)`: arms up, legs kicked back, for the jump. The camera is not touched by either.

## 14. Activity data

Two optional artifacts of a built tile feed the Drive activities (taxi fares, momo delivery, bus route, ride share). Schemas: `Places` and `Transit` in `packages/schema/src/activities.ts`.

- **Inputs.** `bun run pipeline transit` filters `data/raw/valley.osm.pbf` (osmium `tags-filter`, then `cat -f opl`) and writes one JSON file per tile that has any: `data/transit/<id>.json` and `data/places/<id>.json`. `fetch-inputs <id>` downloads them from `data/v1/transit/` and `data/v1/places/` when published (a 404 is not an error), `upload --inputs <id>` publishes them, replacing what is there (they are re-derived with the extract, so they are not skipped as immutable). `build` validates them, copies them to the tile as `transit.json` and `places.json`, lists them in `meta.json` `bytes` and adds their bytes to the `inputsHash`. A tile without these inputs builds exactly as before and has neither file. `PIPELINE_VERSION` is 6.
- **`places.json`**: `{ "places": [{ "id": "n123"|"w456"|"r789", "name", "nameNe"?, "kind", "x", "z" }] }`, tile-local metres. `kind`: `place` (`place=city|town|suburb|neighbourhood|quarter|village|hamlet`), `momo` (`amenity=restaurant|fast_food` with `cuisine` containing `momo`, or a name containing "momo"), `restaurant` (the other restaurants and fast-food places), `landmark` (named `tourism=attraction|museum|viewpoint|hotel`, any `historic`, and `amenity=place_of_worship|hospital|school|college|university|bank|marketplace|bus_station|cinema|theatre`). Unnamed things are skipped; a point and a way of the same name within 15 m count once; a way's position is the centroid of its nodes.
- **`transit.json`**: `{ "routes": [{ "id": "r123", "ref"?, "name", "nameNe"?, "operator"?, "kind": "sajha"|"local", "stops": [{ "id": "n123", "name", "nameNe"?, "lon", "lat" }], "pieces": [[[x, z], ...], ...] }] }`. `stops` is the WHOLE route in driving order, in longitude and latitude, repeated in every tile the route touches (so one tile is enough to start a run, and the next stop's name is known before its tile has loaded); `pieces` is the route's line inside this tile, in driving order, cut at the tile edge, tile-local metres. `kind` is `sajha` when the operator, network or name says Sajha.
- **How a route is built.** The relation's ways are chained end to end (each turned to continue from the last; a way that does not touch it starts a new piece). Stops are the relation's `stop*` member nodes when it lists four or more, in listed order (re-ordered along the line only when neither the line's direction nor its reverse fits them); otherwise the listed stops plus the `highway=bus_stop` / `public_transport` nodes within 30 m of the line, in the order the line passes them. The line is turned to run the way the stops do.
- **What is dropped.** Of the 47 `route=bus` relations in the valley extract, 43 are kept (811 stops; two are Sajha routes). Four are stubs: `r2307657` and `r19354675` list a single node and no ways, `r2998427` has one stop, `r3819066` has two ways and no stop within reach. Bus stops are as mapped: many routes list only their terminals and get their middle stops from the stop nodes near the line.
- **Names.** `name` is the Latin-script spelling (`name:en`, else `name`; a name written only in Devanagari is used as both); `nameNe` is `name:ne`, or `name` when it is in Devanagari. Only the first of several `;`-separated values is kept.

## 15. Explore: landmarks, tour, search, Photo mode and the shared link

- **Landmarks.** `world/heroes/heroes.json` lists 45 landmarks; the 42 with `"tour": true` are the ones the counter reads (`n/42`) and the tour visits. The three with `"tour": false` (Asan Chowk, Gongabu bus park, Kaiser Mahal) are heroes that are not places to stop at. The visited list is saved in the save file (`visited`, a list of slugs). A landmark is visited when the player (on foot or in a vehicle) is within 60 m of it or on its plinth; panning the map camera visits nothing. The tour goes round the stops by nearest neighbour from the Hanuman Dhoka entry, begins at the stop nearest to the view and ends at the stop before it.
- **`places.json` (search index).** `bun run pipeline places` writes `dist/places.json`, `{ "version": 1, "places": [{ "name", "nameNe"?, "kind", "x", "z" }] }`, world metres, at most 8,000 entries, published as `places.json` at the top of the world bucket (`no-cache`, replaced on every upload). Kinds: `place`, `historic`, `tourism`, `worship`, `amenity`, `food`, `shop`. Over the cap the kinds share it evenly (a kind with fewer entries keeps all of them) and entries with a Devanagari name are kept first. The game fetches it once, after the first frame; without it search still finds the 42 landmarks.
- **Shared link.** `?place=<slug>&t=<HH:MM>&weather=<clear|overcast|rain|mist>` plus the map camera's hash `#x,z,distance,tilt,heading` (section on the Explore camera). `place` wins over the saved position; the hash wins over `place`; `visited` is always restored from the save. Photo mode limits pitch to 40-54 degrees.

## 16. The valley overview

- **What it is.** One picture of the whole grid over a coarse terrain. The game draws it wherever a tile is not in: under ground that has not arrived yet, and past the last ring of tiles. The free camera thus never looks at an empty page.
- **Files.** `bun run pipeline overview` writes `dist/overview/<hash>/`. `heights.bin` is the gzip of `encodeOverviewHeights` (`packages/geo/src/overview.ts`): one height each 100 m, 361 x 273 samples, in steps of 0.1 m. `base.webp` is the whole valley at 16 m for each pixel. `<c>_<r>.webp` is one block of 5 x 5 tiles at 4 m for each pixel; the blocks count from the north-west corner.
- **What it shows.** Roofs with a short shadow, roads by class, water, green land and the relief. It reads `data/features`, `data/terrain` and `world/tiles/<id>/overrides.json`, as the tiles do. It chooses a roof colour without the test for a commercial road.
- **Publishing.** The files are immutable and stand under their hash. `OVERVIEW.hash` names the picture that the game reads. Publish with `bun run pipeline upload --overview` before a client with a new hash goes live. Keep the old hash in the bucket: an open page still reads it.
- **In the game.** `world/FarField.ts` asks for the heights and the whole picture one time, after the first tiles. It asks for a block picture when the free camera is nearer than 14 km, and holds 9 of them (4 on a phone). A texture with one texel for each tile cuts the overview out where a tile stands.
