#!/bin/bash
# Build, validate and upload tiles for the publish workflow, then publish the merged manifest.
#
# Usage: tools/ops/publish-tiles.sh changed <tile> [<tile> ...]   the tiles a merge changed
#        tools/ops/publish-tiles.sh all                            every content and terrain tile
#
# Three passes, as tools/ops/rebuild-world.sh does on a laptop:
#   1. build the tiles and their neighbours (validation compares nav seams with every neighbour that is built,
#      so the neighbours must be fresh first; a neighbour is built for the check only and is not uploaded);
#   2. validate the tiles;
#   3. upload the tiles that passed, then publish the manifest merged with the published one.
# A tile that fails keeps its published build: its local build is removed before the manifest is made, so a
# manifest entry never points at objects that are not on the world host. With `all`, more than 10 % of failures
# in a pass stops the run before anything is published (a broken toolchain fails every tile).
# Exit code: 0 when every tile is published, 1 when a tile failed (the others are published) or the run stopped.
#
# Environment: WORLD_BASE_URL (required), P (tiles in parallel, default 4), PIPELINE (the pipeline command, default
# `bun run pipeline`; the tests put a stand-in here), STATE (scratch folder, default .publish), DIST (default dist).
set -u
MODE=${1:-}
[ "$MODE" = changed ] || [ "$MODE" = all ] || { echo "usage: $0 changed <tile>... | all" >&2; exit 2; }
shift
[ -n "${WORLD_BASE_URL:-}" ] || { echo "WORLD_BASE_URL is not set" >&2; exit 2; }
P=${P:-4}
PIPELINE=${PIPELINE:-bun run pipeline}
STATE=${STATE:-.publish}
DIST=${DIST:-dist}
mkdir -p "$STATE" "$DIST"
export PIPELINE STATE

# Every tile of the world, content and terrain: a terrain tile borders content tiles and takes part in their seam checks.
SUMMARY=$STATE/partition-summary.json
[ -f "$SUMMARY" ] || curl -fsS "${WORLD_BASE_URL}data/v1/partition-summary.json" -o "$SUMMARY" || { echo "cannot read the partition summary" >&2; exit 1; }
jq -r '.tiles | to_entries[] | select(.value.kind == "content" or .value.kind == "terrain") | .key' "$SUMMARY" | sort > "$STATE/all.txt"

# The tiles to publish.
if [ "$MODE" = all ]; then cp "$STATE/all.txt" "$STATE/targets.txt"
else printf '%s\n' "$@" | sort -u | grep -x -F -f "$STATE/all.txt" > "$STATE/targets.txt" || true
fi
TOTAL=$(wc -l < "$STATE/targets.txt" | tr -d ' ')
[ "$TOTAL" -gt 0 ] || { echo "no tile to publish"; exit 0; }

# The tiles to build: the targets and the eight tiles round each of them that exist.
awk -F'[xy_]' '{ for (dx = -1; dx <= 1; dx++) for (dy = -1; dy <= 1; dy++) printf "x%02d_y%02d\n", $2 + dx, $4 + dy }' "$STATE/targets.txt" \
  | sort -u | grep -x -F -f "$STATE/all.txt" > "$STATE/build.txt"

# pass <name> <list>: run the pass for each tile of the list, P at a time; writes <name>.ok and <name>.failed.
pass() {
  local name=$1 list=$2
  : > "$STATE/$name.ok"; : > "$STATE/$name.failed"
  export name
  tr '\n' '\0' < "$list" | xargs -0 -n1 -P "$P" bash -c '
    t=$0
    case $name in
      build) $PIPELINE fetch-inputs "$t" > "$STATE/log-$name-$t.txt" 2>&1 && $PIPELINE build "$t" >> "$STATE/log-$name-$t.txt" 2>&1 ;;
      *) $PIPELINE $name "$t" > "$STATE/log-$name-$t.txt" 2>&1 ;;
    esac && echo "$t" >> "$STATE/$name.ok" || { echo "$t" >> "$STATE/$name.failed"; echo "::error::$name failed for $t"; tail -5 "$STATE/log-$name-$t.txt"; }'
  sort -o "$STATE/$name.ok" "$STATE/$name.ok"; sort -o "$STATE/$name.failed" "$STATE/$name.failed"
  echo "$name: $(wc -l < "$STATE/$name.ok" | tr -d ' ') ok, $(wc -l < "$STATE/$name.failed" | tr -d ' ') failed"
}
# Whether a pass failed for more than a tenth of the tiles to publish (held for `all` only: one bad tile of three is not a broken toolchain).
too_many() { [ "$MODE" = all ] && [ "$(grep -c -x -F -f "$STATE/targets.txt" "$STATE/$1.failed")" -gt $((TOTAL / 10)) ]; }

pass build "$STATE/build.txt"
if too_many build; then echo "::error::build failed for more than 10 % of the tiles: nothing is published"; exit 1; fi
grep -x -F -f "$STATE/build.ok" "$STATE/targets.txt" > "$STATE/built-targets.txt" || true

pass validate "$STATE/built-targets.txt"
if too_many validate; then echo "::error::validate failed for more than 10 % of the tiles: nothing is published"; exit 1; fi

pass upload "$STATE/validate.ok"
cp "$STATE/upload.ok" "$STATE/uploaded.txt"
# An upload fails now and then (a timeout, a 429): try the failures again, two at a time.
for round in 1 2 3; do
  [ -s "$STATE/upload.failed" ] || break
  sleep "${RETRY_WAIT_S:-30}"
  cp "$STATE/upload.failed" "$STATE/upload.retry"
  P=2 pass upload "$STATE/upload.retry"
  cat "$STATE/upload.ok" >> "$STATE/uploaded.txt"
done
sort -u -o "$STATE/uploaded.txt" "$STATE/uploaded.txt"

# Only an uploaded tile may be in the manifest: every other local build goes (a failed tile, a neighbour built for the seam check).
grep -v -x -F -f "$STATE/uploaded.txt" "$STATE/build.txt" | while read -r t; do [ -n "$t" ] && rm -rf "$DIST/tiles/$t"; done

if [ -s "$STATE/uploaded.txt" ]; then
  $PIPELINE manifest --merge "${WORLD_BASE_URL}manifest.json" && $PIPELINE upload --manifest || { echo "::error::the manifest was not published"; exit 1; }
  echo "published: $(wc -l < "$STATE/uploaded.txt" | tr -d ' ') of $TOTAL tiles"
else
  echo "no tile passed: the manifest is not changed"
fi
grep -v -x -F -f "$STATE/uploaded.txt" "$STATE/targets.txt" > "$STATE/not-published.txt" || true
if [ -s "$STATE/not-published.txt" ]; then echo "::error::not published (they keep their published build): $(tr '\n' ' ' < "$STATE/not-published.txt")"; exit 1; fi
