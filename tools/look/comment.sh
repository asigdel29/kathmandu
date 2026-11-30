#!/bin/sh
# Posts (or updates) the look gate's report as one comment on a pull request.
# usage: comment.sh <pr number> <summary file> <run url>      needs GH_TOKEN and GITHUB_REPOSITORY
set -eu
marker='<!-- look-gate -->'
body=$(printf '%s\n### ci / look\n\n%s\n\nFrames and the full measure report: [artifact of this run](%s).\n' "$marker" "$(cat "$2")" "$3")
id=$(gh api "repos/$GITHUB_REPOSITORY/issues/$1/comments" --paginate --jq ".[] | select(.body | startswith(\"$marker\")) | .id" | head -n1)
if [ -n "$id" ]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$id" -f body="$body" > /dev/null
else
  gh api -X POST "repos/$GITHUB_REPOSITORY/issues/$1/comments" -f body="$body" > /dev/null
fi
