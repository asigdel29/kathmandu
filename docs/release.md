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

## After a publish: move the pinned manifest

`ci / look` and `ci / perf` read the manifest in `tools/world-pin/`, not the live one. After a publish, move the pin
in a pull request:

```sh
curl -fsS "${WORLD_BASE_URL}manifest.json" -o tools/world-pin/manifest.json
curl -fsS "${WORLD_BASE_URL}manifest.v2.json" -o tools/world-pin/manifest.v2.json
```

Then refresh the reference frames that the new map changes (`docs/runbooks/look.md`).

The pin names each tile and landmark file by its hash. A publish adds files and removes none. Do not remove an old
file from the host while the pin names it: the checks then capture a map with a hole, or fail.

## Other checks

- Cross-browser smoke (Chrome, Safari, Firefox) and trailer: in their own pull requests.
- Freeze, full publish and deploy: the owner of the deploys does them.
