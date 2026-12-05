# Kathmandu World: original plan (decisions, contracts, phase 2, release, risks)

This is the plan the project was built from, trimmed for continuation. Phase 0 (foundation) and Phase 1 (the tile workflow set-up) are done and are left out; the code in the repository is their result. `docs/contracts.md` wins where it and this plan differ. `CONTINUE.md` gives the current state.

## 1. Confirmed decisions (Anu, 2026-11-26)

| Decision | Choice |
|---|---|
| Runtime | Three.js (WebGPURenderer with automatic WebGL2 fallback) in the browser. Unreal Engine is **not** used. Blender is the asset pipeline. |
| Geographic scope v1 | Whole Kathmandu Valley: bbox W 85.19°E, S 27.58°N, E 85.55°N, N 27.82°N (~35.5 km × 26.6 km). |
| Gameplay v1 | GTA-lite: third-person character, drivable tempo/taxi/motorbike, ambient traffic + pedestrians, mission list. |
| Build method | Many small parallel contributions: one tile, landmark or feature per PR, reviewed against the runbooks. CI is the gate. |
| Timeline | See `CONTINUE.md` for the current state and estimate. |
| Repo / hosting | New public repo `asigdel29/kathmandu` at `~/Projects/kathmandu`; app on Cloudflare Pages; tiles + heroes on Cloudflare R2 bucket `kathmandu-world`. |
| "GTA VI style" | Art direction only (§3.7). No Rockstar assets, names, logos or UI. |

---

## 3. Contracts

### 3.1 Coordinate frame

- WGS84 lon/lat in; local metric frame out. Projection: equirectangular tangent plane at `ORIGIN = (lon 85.37, lat 27.70)` with meters-per-degree evaluated once at the origin latitude (formulas in `packages/geo/src/projection.ts`). One function. Every package imports it. Nobody re-implements it.
- Three.js world axes: **X = east (m)**, **Y = up (m, elevation − 1300)**, **Z = −north (m)** (right-handed, Y-up).
- Elevation reference: `BASE_ELEVATION_M = 1300`. Valley floor is at Y ≈ −20…+100; Shivapuri peak ≈ +1430.
- Kathmandu drives on the **left**. Traffic lanes are offset to the left of the direction of travel.

### 3.2 Tile grid

- `TILE_SIZE_M = 800`. Grid anchored at the bbox SW corner. Column `i` counts east from 0, row `j` counts north from 0. Expected grid: **45 columns × 34 rows = 1,530 cells** (the test in Task 6 pins the computed numbers).
- Tile id: `x{ii}_y{jj}` zero-padded, e.g. `x14_y17` (Kathmandu Durbar Square), `x12_y18` (Swayambhunath), `x21_y19` (Boudhanath).
- A cell is `content` if it has ≥ 5 buildings or ≥ 3 road segments, else `terrain` (built automatically, no worker card). Expect ~900–1,100 content cells; the exact number comes from `data/partition-summary.json`.
- **Tile-local coordinates:** every tile artifact is authored relative to the tile's corner with minimum X and minimum Z (north-west corner in world space): `local = world − tileOrigin`, so local x and z are in `[0, 800)`. The runtime places each tile at `tileOrigin`.
- Features are assigned to the tile containing their centroid (buildings, POIs) or split at tile borders (roads, water, landuse). Border split points are computed by one shared function so both tiles get bit-identical coordinates.

### 3.3 Repository layout

```
kathmandu/
  AGENTS.md                      # rules for contributors
  package.json  bun.lock  tsconfig.base.json  vitest.workspace.ts
  .github/workflows/ci.yml       # PR gate: test + build/validate/shoot changed tiles
  .github/workflows/publish.yml  # main: build changed tiles → R2, regenerate manifest
  .github/workflows/app.yml      # main: build apps/game → Cloudflare Pages
  packages/geo/                  # @ktm/geo — constants, projection, grid (zero deps)
  packages/schema/               # @ktm/schema — zod schemas for every JSON contract
  packages/pipeline/             # @ktm/pipeline — bun CLI: ingest, partition, terrain, build, validate, shot, manifest, upload, seed-cards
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

### 3.4 Data vs artifacts

| Lives in git | Built by CI / workers, stored on R2 (`https://world.<r2-public-host>/`) |
|---|---|
| `world/**` JSON + Markdown, Blender `build.py` scripts, pipeline + runtime code | `tiles/<id>/<inputsHash>/{terrain.glb,buildings.glb,roads.glb,water.glb,height.f32,props.json,nav.json,meta.json}` |
| `world/heroes/<slug>/hero.json` (includes `model.sha256`) | `heroes/<slug>/<sha256>/model.glb` |
| nothing binary > 100 KB | `data/v1/features/<id>.geojsonl`, `data/v1/terrain/<id>.f32` (pipeline inputs so CI and workers never re-ingest the whole valley) |
| — | `manifest.json` (no-cache; points at hashed, immutable tile paths), `shots/<pr>/<id>-<view>.png` |

`inputsHash = sha256(features.geojsonl + terrain.f32 + overrides.json + props.extra.json + PIPELINE_VERSION)`.

### 3.5 Tile artifact formats

- `terrain.glb`: 65×65 vertex grid (12.5 m spacing), indexed triangles, `COLOR_0` landcover tint. ≤ 8,192 triangles.
- `height.f32`: 65×65 little-endian Float32, row-major, rows from **north to south** (local z increasing), columns west→east, meters above sea level. 16,900 bytes.
- `buildings.glb`: one mesh, primitive 0 = walls, primitive 1 = roofs. Attributes `POSITION`, `NORMAL`, `TEXCOORD_0` (u = meters along facade, v = meters up), `_STYLE` (float32 scalar, style index from `world/style/building-styles.json`). Buildings' base Y is baked in (no runtime terrain sampling). Budget ≤ 600k triangles, ≤ 8 MB before compression.
- `roads.glb`: primitives grouped by material `asphalt | unpaved | path`. `TEXCOORD_0` u = meters along road, v ∈ [0,1] across. Budget ≤ 120k triangles.
- `water.glb`: flat polygons at terrain min − 0.5 m.
- `props.json`: `{ "props": [{ "type": "streetlight|tree|water_tank|rebar|powerpole|shrine|sign|awning|billboard|taxi_spawn|ped_spawn", "x": 0, "y": 0, "z": 0, "rotY": 0, "scale": 1 }] }` — tile-local coords, Y absolute (elevation − 1300).
- `nav.json`: `{ "nodes": [{ "id": "n_<cmX>_<cmZ>", "x", "y", "z", "border": bool }], "edges": [{ "from", "to", "lanes", "oneway", "speed", "cls", "width" }] }`. Node ids are **world** coordinates quantised to 1 cm, so the same physical point has the same id in both tiles. Runtime stitches tiles by id.
- `meta.json`: validated by `TileMeta` schema (Task 8).
- Hero: `hero.json` validated by `Hero` schema; model is authored in meters, +Y up, origin at ground level at the landmark's anchor lat/lon, facing +Z = south before `rotationDeg` is applied (rotation is about Y, degrees clockwise seen from above).

### 3.6 Ownership and merge rules

- A tile card may change only `world/tiles/<its id>/**`. A hero card may change only `world/heroes/<its slug>/**`. CI fails any PR labelled `tile` or `hero` that touches other paths (Task 40).
- Code cards (`gamedev`, `artist`, pipeline) touch code and get a full review (`docs/runbooks/dot-review.md`) before merge.
- `main` is protected: required checks `ci / test` and `ci / tiles`; squash merge; linear history; no force-push. Branch names: one branch per task (`kathmandu/<task-id>-<slug>` was used so far).
- One PR per card. PR title = card title. PR body: `## Why`, `## What`, `## How to Review`, `## Test Evidence`, last line `Human author: Anubhav Sigdel (anu@getlora.com)`.

### 3.7 Art direction — "GTA VI style" made concrete

Target: dense, lived-in, sun-drenched realism with a cinematic third-person camera. Kathmandu-specific identity comes from density and clutter, not from individual building quality.

- **Light:** physically based sun (`DirectionalLight`, intensity 3.0–4.5 at midday, color 0xfff2dc), hemisphere fill, ACES filmic tone mapping, exposure 1.0. Default demo time 16:30 local (long warm shadows). Shadow map 4096 following the player, 300 m radius.
- **Air:** exponential fog `FogExp2(0xd9c7a8, 0.00012)` (dust haze), sky via `SkyMesh` with turbidity 6, rayleigh 1.5, mie 0.02 (hazier than default).
- **Post:** GTAO (radius 1.2, 8 samples), bloom (threshold 1.0, strength 0.25), vignette 0.3, film grain 0.03, slight chromatic aberration (0.6 px). DoF off while driving.
- **Palette** (`world/style/palette.json`): Newari brick `#8b3a2a`, old wood `#4a2e1c`, plaster white `#e8e2d6`, pastels `#d9c8b4 #c6d3dc #e3cfc0 #cdd8c3`, unfinished RCC grey `#9a9790`, blue tin roof `#3b6ea5`, marigold `#f2a81d`, saffron `#e07a1f`, asphalt `#3b3b3b`, dust `#b89f7e`.
- **Density rules** (pipeline defaults, workers tune per tile): water tanks on 60 % of flat RCC roofs; rebar stubs on 100 % of `rcc_unfinished`; streetlights every 30 m on tertiary and above; power poles every 40 m on residential roads; awnings/shutters on ground floors within 15 m of commercial roads; prayer flags within 150 m of a stupa hero; marigold garlands at shrines.
- **Camera:** over-the-shoulder, 2.4 m back, 1.6 m up, 50° FOV on foot; 6.5 m back, 2.4 m up, 60° FOV driving; soft lag (critically damped spring, 0.12 s).
- **What we do not copy:** any Rockstar logo, font, HUD layout, radio station names, mission names, or character likeness.

### 3.8 Budgets

| Metric | Budget |
|---|---|
| Frame time | ≤ 16.6 ms on M-series Mac at 1440p; ≤ 33 ms on a 2020 Intel laptop at 1080p |
| Loaded tiles | 3×3 full (buildings+roads+props+physics), 7×7 terrain+buildings, 11×11 terrain only |
| Per-tile download | ≤ 3 MB buildings after quantisation (meshopt is a Phase 2 card), ≤ 1 MB roads |
| Draw calls | ≤ 400 per frame (one mesh per tile per layer; props instanced) |
| Hero models | Tier A ≤ 150k tris, Tier B ≤ 60k, Tier C ≤ 25k, textures ≤ 2048² KTX2 |
| Time to first frame | ≤ 6 s on 50 Mbit/s |

### 3.9 Commit and PR rules (apply to every worker, every card)

- `git config user.name "Anubhav Sigdel"`, `git config user.email "64096825+asigdel29@users.noreply.github.com"` in every worktree.
- No `Co-Authored-By`, no "Generated with", no tool names in commits, PR bodies, code comments, docs or `tile.md`.
- Conventional Commits: `feat(tile x14_y17): curate Basantapur`, `feat(hero swayambhunath): model stupa`, `fix(pipeline): ...`.
- Never rebase or force-push a pushed branch; merge `main` into the branch instead.
- Commit only inside your card's allowed paths.

---

## 7. Phase 2 — Gameplay, art, performance (Days 5–13)

All cards assigned to `gamedev` unless marked `artist`; one PR each, labelled `gamedev`/`art`; every code card is TDD (unit tests for pure logic, a Playwright smoke test where the browser is involved). `--parent` links as listed.

| Card | Scope and acceptance | Parents |
|---|---|---|
| **G0 Hero loading** | Runtime loads `manifest.heroes`, places each GLB at `lonLatToLocal(lat, lon)` + terrain height with `rotationDeg`/`scale`; `?hero=<slug>` teleports the player 60 m south of it. Test: a fake manifest with one hero → group added at the right world position. | — |
| **G1 Vehicle physics** | `Vehicle.ts` with Rapier `DynamicRayCastVehicleController`; three tunings in `world/vehicles.json` (tempo 3-wheel 45 km/h, taxi 90 km/h, motorbike 80 km/h); `E` enters/exits the nearest vehicle within 3 m; camera switches to the driving rig; speedometer in the HUD. Test: tuning schema; integration: vehicle spawned on `x14_y17` reaches ≥ 10 m/s on a flat road in headless Playwright within 5 s. | — |
| **G2 Nav graph + traffic** | `NavGraph.ts` stitches `nav.json` of loaded tiles by node id (test: two fixture tiles sharing a border node → one graph); `Traffic.ts` spawns up to 60 vehicles on edges within 300 m, left-hand lanes (`lane centre = centreline − (width/4)·right`), IDM car-following, yield at nodes with ≥ 3 edges, despawn beyond 450 m. Test: IDM never produces negative gap in a 1,000-step simulation. | G1 |
| **G3 Pedestrians** | `Pedestrians.ts`: up to 120 walkers on footways and road edges (offset width/2 + 1 m), density by zone (`old-core` 3×), simple seek-and-avoid steering, spawn at `ped_spawn` props. Capsule placeholders until A4. Test: steering keeps agents on their polyline within 1.5 m. | G2 |
| **G4 Day-night cycle** | Clock runs 1 game hour per 2 real minutes (pause with `P`); `night` uniform drives streetlight heads, window emissive, headlights; sky/sun from `Sky.setTime`. Test: `night` is 0 at 12:00, 1 at 22:00, 0.5 at dusk. | — |
| **G5 Missions** | `MissionSystem.ts` reads `world/missions/*.json` (schema from Task 8); state machine `idle → active(step i) → done/failed`; markers (billboard sprites + minimap dots); HUD text; 10 seed missions written from `tile.md` mission hooks of the core tiles (taxi from Thamel to Patan, momo delivery to Boudha, Ring Road lap, photograph Swayambhunath at sunset, find 5 hiti). Test: FSM transitions with a scripted position feed. | G1 |
| **G6 Minimap and map screen** | Canvas minimap (200 px) drawing nav edges of loaded tiles and markers, north-up, player-centred; `M` opens a full map rendered from `manifest` grid + loaded nav. Test: world→minimap projection. | G2 |
| **G7 Audio** | Ambient loops by zone (CC0 sources listed in `docs/credits.md`), engine loop pitch by speed, horn on `H`, temple bell near `temple_brick` buildings. Smoke test only. | G1 |
| **G8 Character animation** | Load `public/models/characters/player.glb` (from A4) with clips idle/walk/run/jump/enter/drive; `AnimationMixer` blends by `speed`; retarget with `SkeletonUtils`. Placeholder stays until A4 lands. | A4 |
| **G9 Performance** | Meshopt compression in `writeGlb` + `MeshoptDecoder` in the loader; props as `BatchedMesh` where available; LOD-1 tiles drop `_STYLE` windows; frame budget met (§3.8) on `x14_y17` at 1440p — measured with `?perf=1` printing 10-second average frame time; CI smoke asserts < 60 ms in SwiftShader. | — |
| **G10 Pitched roofs** | Pipeline: buildings with `roof: 'pitched'` or Newari-core default with ≤ 6 vertices and OBB fill ratio > 0.8 get a gabled roof along the OBB long axis (ridge height 0.35 × short side), roof material index 8 `tile_roof`. Test: square footprint → ridge at the right height, 4 roof triangles + 2 gable triangles. | — |
| **G11 Terrain-conforming roads** | Pipeline: roads sample terrain at 5 m intervals and the terrain mesh is flattened under roads (vertices within width/2 pulled to road height); removes floating ribbons on slopes. Test: ribbon y never deviates from terrain by more than `lift` + 0.1. | — |
| **G12 Save/resume** | `localStorage` position/time/vehicle; `?reset=1` clears. Test: round trip. | G1 |
| **G13 Gamepad + touch** | Standard gamepad mapping; two-thumb touch on mobile. Smoke only. | G1 |
| **A1 Facade atlas** (`artist`) | 8 tileable 1024² albedo+roughness textures (one per style) packed to a KTX2 atlas; `facade.ts` gains `useAtlas` path. Deliverable: `apps/game/public/textures/facades.ktx2` ≤ 6 MB. | — |
| **A2 Prop models** (`artist`) | GLBs ≤ 2k tris each for every `PropType` into `apps/game/public/models/props/`. | — |
| **A3 Vehicles** (`artist`) | tempo, taxi (generic white hatchback), motorbike, Sajha-style bus; ≤ 15k tris each; wheels as separate named nodes `wheel_fl` etc. | — |
| **A4 Player character** (`artist`) | MPFB/MakeHuman base, Mixamo rig and clips, GLB ≤ 60k tris, 2048² textures; licence recorded in `docs/credits.md`. | — |
| **A5 Terrain textures** (`artist`) | Detail textures blended by `COLOR_0` class: dust, grass, farmland, forest floor. | — |
| **A6 UI skin** (`artist`) | HUD typography and marker sprites in the §3.7 palette; no GTA-derived layouts. | G5 |

Dependencies into Phase 1: none — tiles never depend on gameplay cards. G0 is the one Phase-2 card hero workers need early; create it on Day 4 with priority 9000.

---

## 8. Release (Day 14)

1. Freeze: stop seeding; wait for the board to drain or archive the stragglers; `publish.yml` with `all=true` once (full rebuild with the final pipeline).
2. `bun run pipeline validate-all` (new thin command: validate every tile in the manifest from R2 metadata; report counts) → zero errors.
3. `app.yml` deploy; smoke on `https://kathmandu.pages.dev/?tile=x14_y17` in Chrome, Safari, Firefox; `?view=iso&t=20:00` for the night look.
4. README: what it is, how to play (keys), how it was built (tile grid, open data, one PR per tile), credits: OSM ODbL, Terrain Tiles, CC0 asset sources, fonts. No model/tool names per the standing rule.
5. 60-second trailer: Playwright-driven camera path through Durbar Square → Swayambhu at sunset; `ffmpeg` from frames.

---

## 9. Tests and validation matrix

| Layer | What | How | Gate |
|---|---|---|---|
| geo/schema | projection constants, grid dims, landmark tiles, schemas strict | Vitest | `ci / test` |
| pipeline units | split, classify, partition fixture, heightmap, extrusion winding/normals, ribbon, props, scope | Vitest | `ci / test` |
| tile artifacts | files, schema, budgets, bounds, nav integrity, seams, GLB readable | `pipeline validate` on changed tiles | `ci / tiles` |
| visual | iso + street screenshots per changed tile | Playwright + SwiftShader in CI; reviewed per `docs/runbooks/dot-review.md` | review |
| runtime units | config, rings, nav stitching, IDM, mission FSM, minimap projection, day/night | Vitest | `ci / test` |
| runtime smoke | app boots, `__ktmReady`, no page errors, frame time under SwiftShader threshold | Playwright | `ci / test` (G9 adds the threshold) |
| performance | 10 s average frame time on `x14_y17` at 1440p on the Mac | `?perf=1`, manual, recorded in `docs/perf.md` | release |
| content | banned words, PR body sections, scope | review + `scope-check` | review |

---

## 10. Risks, tradeoffs, open questions

**Questions settled during the build:**
1. **Merge rights.** Tile, landmark, art and pipeline PRs are merged after a review against `docs/runbooks/dot-review.md` when CI is green. Code PRs labelled `gamedev` or `perf` get a full review first.
2. **Repository.** Public.
3. **Domain.** `kathmandu-9av.pages.dev` for the app, the public `r2.dev` host in `docs/contracts.md` section 10 for the world.

**Risks and mitigations:**
- *three `webgpu`/TSL API drift in 0.187.* Mitigation: Tasks 29/31 point at the exact example files in `node_modules/three/examples/`; fallback is `WebGLRenderer` + `EffectComposer` with the same scene graph (one-day cost).
- *Rapier heightfield orientation / trimesh memory.* Mitigation: verify on the Swayambhu hill (Task 35); if trimeshes are too heavy, swap buildings to per-footprint convex hulls created only within 150 m of the player.
- *OSM data gaps outside the core (missing levels, fake footprints).* This is what tile workers are for; `defaultLevels` per zone covers the bulk.
- *SwiftShader screenshots in CI are slow (30–90 s per view).* Acceptable per PR; cap at two views.
- *Terrain resolution (30 m source) makes steep streets uneven.* G11 flattens terrain under roads; accept for v1.
- *Throughput.* About 20-36 tiles merged per day with 4 tiles in parallel. More parallel work needs more review capacity.
- *Review bottleneck.* Reviews are short (~3 min) but serial; land with `tools/ops/land-prs.sh` one PR at a time.
- *Hero quality variance.* Tier A heroes get a second review pass by Anu with photos side by side; Tier C may ship as blocky silhouettes.
- *Licensing.* OSM ODbL requires attribution (README + in-game credits screen); Terrain Tiles require attribution; all audio/texture sources CC0 or recorded in `docs/credits.md`; no Rockstar IP.
- *Trademark names in-game.* Use generic names for brands (department store, airline); real place and temple names are fine.

**Tradeoffs taken:**
- One GitHub issue per backlog (tiles, landmarks), not per tile; the PR title carries the tile id.
- Procedural facades before textured ones; identity comes from density, props and light first.
- Flat roofs everywhere until G10; the old-core skyline is the one place this is visible.
- Tile-local artifacts with hashed immutable paths add a manifest indirection, but make caching and partial republishes trivial.

---

## Appendix A — Hero landmarks (verify each anchor against OSM before modelling)

| Tier | Slug | Name | lat, lon | Tile | Notes |
|---|---|---|---|---|---|
| A | swayambhunath | Swayambhunath Stupa + hilltop complex | 27.7149, 85.2904 | x12_y18 | white dome, gilded harmika with eyes, 13-step spire, 365 steps east |
| A | boudhanath | Boudhanath Stupa | 27.7215, 85.3620 | x21_y19 | three-level mandala plinth, dome 36 m, prayer wheels ring |
| A | pashupatinath | Pashupatinath main temple + ghats | 27.7104, 85.3488 | x19_y18 | two-tier gilded pagoda, Bagmati ghats, Arya Ghat |
| A | ktm-durbar-square | Hanuman Dhoka, Taleju, Kumari Ghar, Kasthamandap, Maju Dega | 27.7043, 85.3070 | x14_y17 | one card, several sub-models in one build.py |
| A | patan-durbar-square | Krishna Mandir, Bhimsen, Taleju Bell, palace | 27.6727, 85.3251 | x16_y13 | stone shikhara Krishna Mandir is the hero |
| A | bhaktapur-durbar-square | 55-Window Palace, Golden Gate, Vatsala | 27.6722, 85.4280 | x29_y13 | plus Taumadhi: see nyatapola |
| A | nyatapola | Nyatapola Temple + Taumadhi Square | 27.6710, 85.4291 | x29_y13 | five tiers, 30 m, five pairs of guardians |
| A | dharahara | Dharahara (rebuilt) | 27.7006, 85.3120 | x14_y17 | 72 m white tower, old base beside it |
| B | narayanhiti | Narayanhiti Palace Museum | 27.7141, 85.3186 | x15_y18 | pink 1960s palace, gate on Durbar Marg |
| B | garden-of-dreams | Garden of Dreams | 27.7146, 85.3144 | x15_y18 | pavilions and pond, neo-classical |
| B | rani-pokhari | Rani Pokhari + Balgopaleshwar | 27.7073, 85.3146 | x15_y17 | pond with central shikhara |
| B | singha-durbar | Singha Durbar | 27.6983, 85.3230 | x16_y17 | long white neo-classical facade |
| B | tribhuvan-airport | TIA terminal + control tower | 27.6966, 85.3591 | x21_y16 | brick terminal, runway from OSM |
| B | dashrath-rangasala | National Stadium | 27.6935, 85.3172 | x15_y16 | oval stands |
| B | asan-chowk | Asan Chowk + Annapurna Temple | 27.7083, 85.3113 | x14_y17 | market square, three-tier temple |
| B | indra-chowk | Akash Bhairav | 27.7064, 85.3094 | x14_y17 | |
| B | kirtipur-bagh-bhairav | Bagh Bhairav Temple | 27.6788, 85.2778 | x11_y14 | hilltop |
| B | budhanilkantha | Sleeping Vishnu | 27.7791, 85.3617 | x21_y25 | reclining statue in a pond |
| B | kopan | Kopan Monastery | 27.7427, 85.3637 | x21_y21 | hilltop gompa |
| B | changu-narayan | Changu Narayan | 27.7161, 85.4278 | x29_y18 | two-tier, hilltop |
| C | golden-temple | Hiranya Varna Mahavihar | 27.6749, 85.3243 | x16_y13 | courtyard, gilded facade |
| C | mahabouddha | Mahabouddha Temple | 27.6716, 85.3273 | x16_y13 | terracotta shikhara |
| C | kumbheshwar | Kumbheshwar Temple | 27.6769, 85.3240 | x16_y13 | five tiers |
| C | chobhar-gorge | Chobhar Gorge + Jal Binayak | 27.6612, 85.2918 | x12_y12 | |
| C | taudaha | Taudaha Lake | 27.6490, 85.2810 | x11_y10 | water + shore |
| C | gokarna-mahadev | Gokarna Mahadev | 27.7419, 85.3900 | x24_y21 | riverside |
| C | bajrayogini | Bajrayogini, Sankhu | 27.7497, 85.4700 | x33_y22 | forest hillside |
| C | dattatreya | Dattatreya Square | 27.6731, 85.4349 | x29_y13 | |
| C | kaiser-mahal | Kaiser Mahal / Thamel Chowk | 27.7150, 85.3135 | x15_y18 | |
| C | gongabu-bus-park | New Bus Park | 27.7352, 85.3145 | x15_y20 | sheds and bus bays |

Tile ids above for everything except the three verified landmarks were computed by hand; `bun run pipeline hero-tile <lat> <lon>` (one-line helper on `tileIndexAt`) prints the authoritative id — the hero worker fixes `hero.json.tile` from it.

## Appendix B — PR body template (`.github/pull_request_template.md`)

```markdown
## Why
<one paragraph: which card, which place, what was wrong or missing>

## What
<bullets: files changed and the decisions taken>

## How to Review
<open these shots; check these three things>

## Test Evidence
<paste: `bun run pipeline validate <id>` output; `bun run test` summary>

Human author: Anubhav Sigdel (anu@getlora.com)
```

