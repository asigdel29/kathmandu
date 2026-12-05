---
name: Tile
about: Curate one content tile
labels: tile
---
Tile: `<id>` - <neighbourhood>

Follow `docs/runbooks/tile.md`. Allowed paths: `world/tiles/<id>/**`.

## Acceptance
1. `bun run pipeline validate <id>` prints `OK <id>`.
2. `overrides.json`, `props.extra.json`, `tile.md` exist and pass schema (CI).
3. Street and iso shots show no floating or sunken buildings and continuous roads at the edges.
4. One PR labelled `tile`, CI green, reviewed per `docs/runbooks/dot-review.md`.
