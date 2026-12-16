#!/bin/bash
# Prints `true` when a CI run changed nothing but the data files of tiles, else `false`.
#
# Usage: tools/ops/ci-world-data-only.sh <base commit>
#
# A tile pull request changes three data files in one tile folder. No code reads them at test time: the tiles
# job builds and validates the tile, and that is the gate for it. Such a run takes the short path of the test
# job (the pipeline's and the schema's tests) in place of the type check, the game's tests and the browser run.
# An empty base, or no change at all, gives `false`: when in doubt the full path runs.
set -u
BASE=${1:-}
[ -n "$BASE" ] || { echo false; exit 0; }
FILES=$(git diff --name-only "$BASE" HEAD 2> /dev/null) || { echo false; exit 0; }
[ -n "$FILES" ] || { echo false; exit 0; }
if echo "$FILES" | grep -qvE '^world/tiles/x[0-9]{2}_y[0-9]{2}/(overrides\.json|props\.extra\.json|tile\.md)$'; then echo false; else echo true; fi
