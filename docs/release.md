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

## The road mask

A road that cars drive on has no contour card under it. The game reads where those roads are from one file, the road
mask (`roadflat/<sha256>.bin`, `packages/geo/src/roadFlat.ts`). The manifest names it in `roadFlat`.

- `bun run pipeline manifest` makes the mask from the nav files that the manifest points at. It reads a local build
  when it has one, and the world host for every other tile. It stops when a nav file cannot be read.
- `bun run pipeline upload --manifest` uploads the mask before the manifest. No tile is built or uploaded again.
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
# keep the manifest of today for the way back
curl -fsS "${WORLD_BASE_URL}manifest.json" -o manifest.before.json
# make the mask and the new manifest (reads one nav file for each tile)
bun run pipeline manifest --merge "${WORLD_BASE_URL}manifest.json"
# upload the mask first, then the manifest
bun run pipeline upload --manifest
bun run pipeline validate-all
```

The manifest also takes the landmark recipes of the checkout. Compare `dist/manifest.json` with
`manifest.before.json` before the upload.

The way back is the old manifest. The mask stays on the host, and no app reads it then.

```sh
$WRANGLER r2 object put kathmandu-world/manifest.json --remote --file manifest.before.json \
  --content-type application/json --cache-control no-cache
```

## After a publish: move the pinned manifest

`ci / look` and `ci / perf` read the manifest in `tools/world-pin/`, not the live one. After a publish, move the pin
in a pull request:

```sh
curl -fsS "${WORLD_BASE_URL}manifest.json" -o tools/world-pin/manifest.json
```

Then refresh the reference frames that the new map changes (`docs/runbooks/look.md`).

The pin names each tile and landmark file by its hash. A publish adds files and removes none. Do not remove an old
file from the host while the pin names it: the checks then capture a map with a hole, or fail.

## Other checks

- Cross-browser smoke (Chrome, Safari, Firefox) and trailer: in their own pull requests.
- Freeze, full publish and deploy: the owner of the deploys does them.
