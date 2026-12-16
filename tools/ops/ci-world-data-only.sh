#!/bin/bash
# Prints `true` when a CI run changed nothing but the data files of tiles, else `false`.
#
# Usage: tools/ops/ci-world-data-only.sh <base commit>
#
# A tile pull request changes three data files in one tile folder. No code reads them at test time: the tiles
# job builds and validates the tile, and that is the gate for it. Such a run takes the short path of the test
# job (the pipeline's and the schema's tests) in place of the type check, the game's tests and the browser run.
# A move counts as a removal and an addition, so a file that moves from outside the tile data to a data file is a
# change outside the tile data. A data file must be a plain file: a link, or a file that can run, is not tile data.
# An empty base, or no change at all, gives `false`: when in doubt the full path runs.
set -u
BASE=${1:-}
[ -n "$BASE" ] || { echo false; exit 0; }
# One line for each changed path: `:<mode before> <mode after> <object before> <object after> <A, M or D><tab><path>`.
CHANGES=$(git diff --no-renames --raw "$BASE" HEAD 2> /dev/null) || { echo false; exit 0; }
[ -n "$CHANGES" ] || { echo false; exit 0; }
DATA_FILE=$'^:(000000|100644) (000000|100644) [0-9a-f]+ [0-9a-f]+ [AMD]\tworld/tiles/x[0-9]{2}_y[0-9]{2}/(overrides\\.json|props\\.extra\\.json|tile\\.md)$'
if echo "$CHANGES" | grep -qvE "$DATA_FILE"; then echo false; else echo true; fi
