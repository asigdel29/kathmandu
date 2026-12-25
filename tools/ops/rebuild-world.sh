#!/bin/bash
# Rebuild every content and terrain tile with the current pipeline, then publish.
# Three passes: build all (validation compares nav seams with neighbours, so every neighbour must be fresh
# first), then validate all, then upload the changed objects and publish the merged manifest.
# Each pass is restartable: finished tiles are kept in a done-list under $STATE and skipped on the next run.
#
# Usage: tools/ops/rebuild-world.sh [parallel]      (default 3; run from the repository root)
# Needs: wrangler logged in to the account that owns the bucket (or CLOUDFLARE_API_TOKEN set).
# Takes: several hours for all 1,530 tiles at parallel 3.
set -u
P=${1:-3}
REPO=$(git rev-parse --show-toplevel) || exit 1
STATE=${STATE:-$REPO/.rebuild}
LOG=$STATE/rebuild.log
export WORLD_BASE_URL=${WORLD_BASE_URL:-https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/}
mkdir -p "$STATE" "$REPO/data" "$REPO/dist"
export STATE
cd "$REPO" || exit 1
# Stay below interactive work: at full priority, parallel 4 drives the load very high on an 8-core laptop.
renice -n 15 $$ > /dev/null 2>&1
git pull -q --ff-only origin main
# Dependencies change with merged PRs: install before building, or every tile fails.
bun install --frozen-lockfile > /dev/null 2>&1 || { echo "$(date -u +%FT%TZ) bun install failed; aborting" >> "$LOG"; exit 1; }
[ -f data/partition-summary.json ] || curl -fsS "${WORLD_BASE_URL}data/v1/partition-summary.json" -o data/partition-summary.json || exit 1
python3 - > "$STATE/all.txt" <<'EOF'
import json
tiles = json.load(open('data/partition-summary.json'))['tiles']
# Terrain tiles too: they border content tiles, and validation compares nav seams with every
# neighbour, so a terrain tile left on an old build fails the seam check of the content tile next to it.
for k, v in sorted(tiles.items()):
    if v.get('kind') in ('content', 'terrain'):
        print(k)
EOF
pass_run() {  # pass_run <name> <pipeline command> [source list]
  local name=$1 cmd=$2 src=${3:-$STATE/all.txt} done=$STATE/$1.done fail=$STATE/$1.failed
  touch "$done"; : > "$fail"
  grep -v -x -F -f "$done" "$src" > "$STATE/$name.pending" || true
  echo "$(date -u +%FT%TZ) $name start pending=$(wc -l < "$STATE/$name.pending" | tr -d ' ') parallel=$P" >> "$LOG"
  export name cmd done fail
  tr '\n' '\0' < "$STATE/$name.pending" | xargs -0 -n1 -P "$P" bash -c '
    t=$0
    if { [ "$name" != build ] || bun run pipeline fetch-inputs "$t" > /dev/null 2>&1; } &&
       bun run pipeline $cmd "$t" > "$STATE/err-$name-$t.txt" 2>&1; then
      echo "$t" >> "$done"; rm -f "$STATE/err-$name-$t.txt"
    else
      echo "$t" >> "$fail"
    fi'
  echo "$(date -u +%FT%TZ) $name end done=$(wc -l < "$done" | tr -d ' ') failed=$(wc -l < "$fail" | tr -d ' ')" >> "$LOG"
}
pass_run build build
# A broken toolchain fails every tile: stop before anything is pruned or published.
TOTAL=$(wc -l < "$STATE/all.txt" | tr -d ' ')
too_many() { [ "$(wc -l < "$STATE/$1.failed" | tr -d ' ')" -gt $((TOTAL / 10)) ]; }
if too_many build; then echo "$(date -u +%FT%TZ) build failed for more than 10 % of tiles; aborting before validate and publish" >> "$LOG"; tail -3 "$LOG"; exit 1; fi
pass_run validate validate
if too_many validate; then echo "$(date -u +%FT%TZ) validate failed for more than 10 % of tiles; aborting before upload and publish" >> "$LOG"; tail -3 "$LOG"; exit 1; fi
pass_run upload upload "$STATE/validate.done"
# Uploads fail now and then (timeouts, 429, 401/403): retry only the failures, at lower parallelism.
for round in 1 2 3; do
  [ -s "$STATE/upload.failed" ] || break
  sleep 30; P=2
  pass_run upload upload "$STATE/validate.done"
done
# Tiles that failed validation or upload keep their published build: drop the new local build so the merged
# manifest falls back to the remote entry. A manifest entry must never point at objects that are not uploaded.
cat "$STATE/validate.failed" "$STATE/upload.failed" | while read -r t; do [ -n "$t" ] && rm -rf "$REPO/dist/tiles/$t"; done
bun run pipeline manifest --merge "${WORLD_BASE_URL}manifest.json" >> "$LOG" 2>&1 && bun run pipeline upload --manifest >> "$LOG" 2>&1 \
  && echo "$(date -u +%FT%TZ) manifest published" >> "$LOG" || { echo "$(date -u +%FT%TZ) manifest NOT published" >> "$LOG"; failed=1; }
# The search list (places.json) comes from the inputs of the build pass: it is published with each world.
bun run pipeline places >> "$LOG" 2>&1 && bun run pipeline upload --places >> "$LOG" 2>&1 \
  && echo "$(date -u +%FT%TZ) places published" >> "$LOG" || { echo "$(date -u +%FT%TZ) places NOT published" >> "$LOG"; failed=1; }
tail -4 "$LOG"
# A publish step that failed must not look like a success. What the other steps published stays published.
[ -z "${failed:-}" ]
