#!/bin/sh
# Downloads the frames of main the look gate compares with, and says whether the pull request accepts new frames.
# usage: baseline.sh <dir> [<pr number>]      needs GH_TOKEN and GITHUB_REPOSITORY; writes LOOK_BASELINE and LOOK_ACCEPT to $GITHUB_ENV
#   LOOK_BASELINE_RUN=<run id>: take the `look-frames-*` artifact of that run instead (to measure the noise of two runs of one commit)
set -eu
dir=$1
pr=${2:-}
env_file=${GITHUB_ENV:-/dev/null}
mkdir -p "$dir"
api="repos/$GITHUB_REPOSITORY/actions"
if [ -n "${LOOK_BASELINE_RUN:-}" ]; then
  id=$(gh api "$api/runs/$LOOK_BASELINE_RUN/artifacts" --jq '[.artifacts[] | select(.name | startswith("look-frames-")) | select(.expired | not)] | sort_by(.created_at) | last | .id // empty')
  from="run $LOOK_BASELINE_RUN"
else
  id=$(gh api "$api/artifacts?name=look-baseline&per_page=100" --jq '[.artifacts[] | select(.expired | not) | select(.workflow_run.head_branch == "main")] | sort_by(.created_at) | last | .id // empty')
  from="main"
fi
if [ -n "$id" ]; then
  gh api "$api/artifacts/$id/zip" > "$dir.zip"
  unzip -q -o "$dir.zip" -d "$dir"
  rm -f "$dir.zip" "$dir"/*.diff.png
  echo "baseline: artifact $id from $from: $(ls "$dir" | grep -c '\.png$') frames"
  echo "LOOK_BASELINE=$PWD/$dir" >> "$env_file"
else
  echo "::warning::look: no baseline artifact from $from yet: the frames are not compared"
fi
if [ -n "$pr" ] && gh api "repos/$GITHUB_REPOSITORY/issues/$pr/labels" --jq '.[].name' | grep -qx paper; then
  echo "the pull request has the paper label: a changed frame warns"
  echo "LOOK_ACCEPT=1" >> "$env_file"
fi
