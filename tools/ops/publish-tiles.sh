#!/bin/bash
# Build, validate and upload tiles for the publish workflow, then publish the merged manifest.
#
# Usage: tools/ops/publish-tiles.sh changed [<tile> ...]   the tiles a merge changed (none: only the manifest)
#        tools/ops/publish-tiles.sh all                     every content and terrain tile
#
# Three passes, as tools/ops/rebuild-world.sh does on a laptop:
#   1. build the tiles and their neighbours (validation compares nav seams with every neighbour that is built,
#      so the neighbours must be fresh first; a neighbour is built for the check only and is not uploaded);
#   2. validate the tiles;
#   3. upload the tiles that passed, then publish the manifest merged with the published one.
# The manifest takes every build under $DIST/tiles, so every build that this run did not upload is removed
# first (a failed tile, a neighbour, a build left by an earlier run). A manifest entry then never points at
# objects that are not on the world host, and a tile that fails keeps its published build.
# With `all`, more than 10 % of failures in a pass stops the run before anything is published (a broken
# toolchain fails every tile). A tile that is not started before the time limit counts as failed, so a long
# run publishes what it uploaded and does not end at the job limit with nothing published.
# Exit code: 0 when every tile is published, 1 when a tile failed (the others are published) or the run stopped.
#
# Environment: WORLD_BASE_URL (required), P (tiles in parallel, default 4), PIPELINE (the pipeline command, default
# `bun run pipeline`; the tests put a stand-in here), STATE (scratch folder, default .publish), DIST (default dist),
# DEADLINE_MIN (time limit in minutes, default 300), FETCH_WAIT_S and RETRY_WAIT_S (waits before a new try).
set -u
export LC_ALL=C
MODE=${1:-}
[ "$MODE" = changed ] || [ "$MODE" = all ] || { echo "usage: $0 changed [<tile> ...] | all" >&2; exit 2; }
shift
[ -n "${WORLD_BASE_URL:-}" ] || { echo "WORLD_BASE_URL is not set" >&2; exit 2; }
# The pipeline writes below the repository root, whatever the folder the script is called from.
ROOT=$(cd "$(dirname "$0")/../.." && pwd) || exit 1
cd "$ROOT" || exit 1
P=${P:-4}
PIPELINE=${PIPELINE:-bun run pipeline}
STATE=${STATE:-$ROOT/.publish}
DIST=${DIST:-$ROOT/dist}
FETCH_WAIT_S=${FETCH_WAIT_S:-20}
DEADLINE=$(($(date +%s) + ${DEADLINE_MIN:-300} * 60))
mkdir -p "$STATE" "$DIST"
export PIPELINE STATE FETCH_WAIT_S DEADLINE

# Every tile of the world, content and terrain: a terrain tile borders content tiles and takes part in their seam checks.
SUMMARY=$STATE/partition-summary.json
[ -f "$SUMMARY" ] || curl -fsS --retry 3 "${WORLD_BASE_URL}data/v1/partition-summary.json" -o "$SUMMARY" || { echo "::error::cannot read the partition summary" >&2; exit 1; }
jq -r '.tiles | to_entries[] | select(.value.kind == "content" or .value.kind == "terrain") | .key' "$SUMMARY" | sort > "$STATE/all.txt"
# An empty list would make every tile "not in the world" and end the run green with nothing published.
[ -s "$STATE/all.txt" ] || { echo "::error::the partition summary lists no tile" >&2; exit 1; }

# The tiles to publish.
if [ "$MODE" = all ]; then cp "$STATE/all.txt" "$STATE/targets.txt"
else printf '%s\n' "$@" | sort -u | grep -x -F -f "$STATE/all.txt" > "$STATE/targets.txt" || true
fi
TOTAL=$(wc -l < "$STATE/targets.txt" | tr -d ' ')

# The tiles to build: the targets and the eight tiles round each of them that exist.
awk -F'[xy_]' '{ for (dx = -1; dx <= 1; dx++) for (dy = -1; dy <= 1; dy++) printf "x%02d_y%02d\n", $2 + dx, $4 + dy }' "$STATE/targets.txt" \
  | sort -u | grep -x -F -f "$STATE/all.txt" > "$STATE/build.txt" || true

# pass <name> <list>: run the pass for each tile of the list, P at a time; writes <name>.ok and <name>.failed.
pass() {
  local name=$1 list=$2
  : > "$STATE/$name.ok"; : > "$STATE/$name.failed"
  # GNU xargs runs its command one time for an empty list; BSD xargs does not.
  [ -s "$list" ] || { echo "$name: no tile"; return 0; }
  export name
  tr '\n' '\0' < "$list" | xargs -0 -n1 -P "$P" bash -c '
    t=$0
    log=$STATE/log-$name-$t.txt
    run() {
      [ "$(date +%s)" -lt "$DEADLINE" ] || { echo "not started: the time limit of the run was reached" > "$log"; return 1; }
      case $name in
        build)
          # The world host answers 429 to a fast loop of requests: wait and try the download again.
          for try in 1 2 3; do
            $PIPELINE fetch-inputs "$t" > "$log" 2>&1 && break
            [ "$try" = 3 ] && return 1
            sleep $((try * FETCH_WAIT_S))
          done
          $PIPELINE build "$t" >> "$log" 2>&1 ;;
        *) $PIPELINE $name "$t" > "$log" 2>&1 ;;
      esac
    }
    if run; then echo "$t" >> "$STATE/$name.ok"; else echo "$t" >> "$STATE/$name.failed"; echo "::error::$name failed for $t"; tail -5 "$log"; fi'
  sort -o "$STATE/$name.ok" "$STATE/$name.ok"; sort -o "$STATE/$name.failed" "$STATE/$name.failed"
  echo "$name: $(wc -l < "$STATE/$name.ok" | tr -d ' ') ok, $(wc -l < "$STATE/$name.failed" | tr -d ' ') failed"
}
# Whether a pass failed for more than a tenth of the tiles to publish (held for `all` only: one bad tile of three is not a broken toolchain).
too_many() { [ "$MODE" = all ] && [ "$(grep -c -x -F -f "$STATE/targets.txt" "$STATE/$1.failed")" -gt $((TOTAL / 10)) ]; }

: > "$STATE/uploaded.txt"
if [ "$TOTAL" -gt 0 ]; then
  pass build "$STATE/build.txt"
  if too_many build; then echo "::error::build failed for more than 10 % of the tiles: nothing is published"; exit 1; fi
  grep -x -F -f "$STATE/build.ok" "$STATE/targets.txt" > "$STATE/built-targets.txt" || true
  # A neighbour that is not built takes no part in the seam check: say which seams were not compared.
  if [ -s "$STATE/build.failed" ] && [ -s "$STATE/built-targets.txt" ]; then
    awk -F'[xy_]' 'NR == FNR { bad[$0]; next }
      { for (dx = -1; dx <= 1; dx++) for (dy = -1; dy <= 1; dy++) { n = sprintf("x%02d_y%02d", $2 + dx, $4 + dy); if (n in bad) print "::warning::" $0 ": the seam with " n " is not checked (" n " was not built)" } }' \
      "$STATE/build.failed" "$STATE/built-targets.txt"
  fi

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
else
  echo "no tile to publish: only the manifest"
fi

# Only an uploaded tile may be in the manifest: every other local build goes.
for d in "$DIST"/tiles/*/; do
  [ -d "$d" ] || continue
  t=$(basename "$d")
  grep -q -x -F -e "$t" "$STATE/uploaded.txt" || rm -rf "$d"
done

if [ "$TOTAL" -eq 0 ] || [ -s "$STATE/uploaded.txt" ]; then
  # The merge reads the published manifest from the world host, which can answer 429: try three times.
  for try in 1 2 3; do
    $PIPELINE manifest --merge "${WORLD_BASE_URL}manifest.json" && $PIPELINE upload --manifest && break
    [ "$try" = 3 ] && { echo "::error::the manifest was not published"; exit 1; }
    sleep "${RETRY_WAIT_S:-30}"
  done
  echo "published: $(wc -l < "$STATE/uploaded.txt" | tr -d ' ') of $TOTAL tiles"
else
  echo "no tile passed: the manifest is not changed"
fi
grep -v -x -F -f "$STATE/uploaded.txt" "$STATE/targets.txt" > "$STATE/not-published.txt" || true
if [ -s "$STATE/not-published.txt" ]; then echo "::error::not published (they keep their published build): $(tr '\n' ' ' < "$STATE/not-published.txt")"; exit 1; fi
exit 0
