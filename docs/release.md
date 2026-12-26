# Release v1

This page records the release checks of v1 (#213) and their results. Each check gives the command, the date and
the result. Run a check again after a full publish, and replace its result here.

## Scope

An uncurated tile counts as done for v1. It builds from open data with pipeline defaults. Curation (#208) is polish
and can land after the release.

## World check: `bun run pipeline validate-all`

The command reads `manifest.json` and the small files of every tile from the world host. It does not download
geometry. It exits with 1 when a tile has an error.

```sh
export WORLD_BASE_URL=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/
bun run pipeline validate-all --warnings
```

Result on 2026-12-22, against the published world (main at `3f06918`):

| Figure | Count |
|---|---|
| Tiles in the manifest | 1,530 (1,419 content, 111 terrain) |
| Tiles without an error | 1,530 |
| Errors | 0 (content 0, terrain 0) |
| Warnings | 182 in 145 tiles, all of kind `layer` |
| Requests | 16,509 |
| Time | 406 s |

Exit code 0. The target of #213 is zero errors: met.

Each warning is `buildings.glb: empty layer` or `roads.glb: empty layer`: the open data has no building or no road
on that tile (forest, fields, hills). The check reports an empty layer as a warning, not as an error. Run with
`--warnings` to list them.

## Publish and roll back the map

The map has two manifest files: `manifest.json` and `manifest.v2.json`. The game reads `manifest.v2.json` first.
Always publish, restore and remove them as a pair.

A game from before the compact file does not ask for it. Thus you can upload the first compact file before
the release of the game. The pinned file is safe when the live `manifest.json` is the pinned one. The command
below compares the two files first, and uploads only when they are equal:

```sh
curl -fsS --compressed "${WORLD_BASE_URL}manifest.json" | cmp - tools/world-pin/manifest.json &&
  wrangler r2 object put kathmandu-world/manifest.v2.json --remote --file tools/world-pin/manifest.v2.json --content-type application/json --cache-control no-cache
```

1. Before a publish, save the two live files. The second command fails when the host has no compact file.

```sh
mkdir -p rollback
curl -fsS --compressed "${WORLD_BASE_URL}manifest.json" -o rollback/manifest.json
curl -fsS --compressed "${WORLD_BASE_URL}manifest.v2.json" -o rollback/manifest.v2.json
```

2. Publish: `bun run pipeline upload --manifest`.
3. Check: `bun run pipeline validate-all`.

To roll back, put the two saved files back:

```sh
wrangler r2 object put kathmandu-world/manifest.json --remote --file rollback/manifest.json --content-type application/json --cache-control no-cache
wrangler r2 object put kathmandu-world/manifest.v2.json --remote --file rollback/manifest.v2.json --content-type application/json --cache-control no-cache
```

If you saved no `manifest.v2.json`, put back `manifest.json` and remove the compact file:

```sh
wrangler r2 object put kathmandu-world/manifest.json --remote --file rollback/manifest.json --content-type application/json --cache-control no-cache
wrangler r2 object delete kathmandu-world/manifest.v2.json --remote
```

Then run `bun run pipeline validate-all` again.

## The road mask

A road that cars drive on has no contour card under it. The game reads where those roads are from one file, the road
mask (`roadflat/<hash>/<block>.bin`, `packages/geo/src/roadMask.ts`): one file for each block of 8 x 8 tiles that has a
car road. The manifest names the set in `roadFlat`.

- `bun run pipeline manifest` makes the mask from the nav files that the manifest points at. It reads a local build
  when it has one, and the world host for every other tile. It stops when a nav file cannot be read.
- `bun run pipeline upload --manifest` uploads the mask's files before the manifest. No tile is built or uploaded again.
- `bun run pipeline validate-all` makes the mask again from the published nav files. It gives an error of kind
  `roadflat` when the result is not the mask that the manifest names.

A manifest without the key gives the relief without the road rule. An old app ignores the key.

### Publish the mask by hand

A merge does not publish it: the publish workflow has no Cloudflare token and skips each run. Do these steps after
the new app is deployed. Use a clean checkout of `main`, with no `dist/` folder: the command puts each local build in
the manifest. `wrangler` must be signed in to the Cloudflare account of the bucket.

```sh
export WORLD_BASE_URL=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/
export WRANGLER='bunx wrangler@4.122.0'
bun install --frozen-lockfile
test ! -e dist
# keep the two manifest files of today for the way back
mkdir -p rollback
curl -fsS --compressed "${WORLD_BASE_URL}manifest.json" -o rollback/manifest.json
curl -fsS --compressed "${WORLD_BASE_URL}manifest.v2.json" -o rollback/manifest.v2.json  # fails when the host has none yet
# make the mask and the new manifest files (reads one nav file for each tile)
bun run pipeline manifest --merge "${WORLD_BASE_URL}manifest.json"
# upload the mask's files first, then the two manifest files
bun run pipeline upload --manifest
bun run pipeline validate-all
```

The manifest also takes the landmark recipes of the checkout. Compare `dist/manifest.json` with
`rollback/manifest.json` before the upload.

The way back is the two old files, as in the steps above. The mask stays on the host, and no app reads it then.

## After a publish: move the pinned manifest

`ci / look` and `ci / perf` read the manifest in `tools/world-pin/`, not the live one. After a publish, move the pin
in a pull request:

```sh
curl -fsS --compressed "${WORLD_BASE_URL}manifest.json" -o tools/world-pin/manifest.json
curl -fsS --compressed "${WORLD_BASE_URL}manifest.v2.json" -o tools/world-pin/manifest.v2.json
```

Then refresh the reference frames that the new map changes (`docs/runbooks/look.md`).

The pin names each tile and landmark file by its hash. A publish adds files and removes none. Do not remove an old
file from the host while the pin names it: the checks then capture a map with a hole, or fail.

## Other checks

- Cross-browser smoke (Chrome, Safari, Firefox) and trailer: in their own pull requests.
- Freeze, full publish and deploy: the owner of the deploys does them.
