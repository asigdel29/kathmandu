#!/bin/bash
# Say what the publish workflow must do for the commits since the last publish.
#
# Usage: tools/ops/publish-plan.sh      (in a checkout with the full history; prints `key=value` lines)
#   mode     all | changed
#   tiles    the tiles whose files under world/tiles/ changed (mode changed)
#   heroes   the landmarks whose hero.json was added or changed
#   app      true when a file that the app is built from changed (the push paths of .github/workflows/app.yml)
#   rebuild  push | range when PIPELINE_VERSION changed in this push | earlier in the range; empty when it did not
#   before   the commit that the changes are counted from
#
# The changes are counted from the last commit that a publish run finished for (LAST_PUBLISHED), not from the
# commit before this push: a run that failed or was cancelled leaves its tiles to the next run.
# A new PIPELINE_VERSION gives every tile a new path, so the world needs a full rebuild. That is hours of work
# and is not started from a push: the plan only reports it, and tools/ops/rebuild-world.sh does it.
# A name goes into the output only when it has the form of a tile id or a landmark slug, because the workflow
# passes the lists to a shell.
#
# Environment: SHA (default HEAD), LAST_PUBLISHED, EVENT_BEFORE (the commit before the push), ALL (true: mode all),
# APP_WORKFLOW (default .github/workflows/app.yml).
set -u
export LC_ALL=C
SHA=${SHA:-HEAD}
APP_WORKFLOW=${APP_WORKFLOW:-.github/workflows/app.yml}
VERSION_FILE=packages/geo/src/constants.ts
# A commit that git cannot read would give empty lists, and a run that publishes nothing and passes.
git cat-file -e "$SHA^{commit}" 2> /dev/null || { echo "::error::$SHA is not a commit of this checkout" >&2; exit 1; }

# Whether $1 is a commit that $SHA has in its history.
usable() { [ -n "$1" ] && git cat-file -e "$1^{commit}" 2> /dev/null && git merge-base --is-ancestor "$1" "$SHA" 2> /dev/null; }
# The PIPELINE_VERSION line of commit $1.
version_at() { git show "$1:$VERSION_FILE" 2> /dev/null | grep -E 'PIPELINE_VERSION *=' | tr -d ' '; }

PUSH_BEFORE=
if usable "${EVENT_BEFORE:-}"; then PUSH_BEFORE=$EVENT_BEFORE; fi
if usable "${LAST_PUBLISHED:-}"; then BEFORE=$LAST_PUBLISHED
elif [ -n "$PUSH_BEFORE" ]; then BEFORE=$PUSH_BEFORE
elif git rev-parse -q --verify "$SHA~1" > /dev/null; then BEFORE=$(git rev-parse "$SHA~1")
else BEFORE=$(git hash-object -t tree /dev/null)
fi
# The files of the pathspecs that changed.
changed() { git diff --name-only $FILTER "$BEFORE" "$SHA" -- "$@"; }
FILTER=

MODE=changed; TILES=; REBUILD=
if [ "${ALL:-}" = true ]; then
  MODE=all
else
  TILES=$(changed world/tiles/ | awk -F/ '{ print $3 }' | grep -E -x 'x[0-9]{2}_y[0-9]{2}' | sort -u | tr '\n' ' ')
  if [ "$(version_at "$BEFORE")" != "$(version_at "$SHA")" ]; then
    REBUILD=range
    if [ -z "$PUSH_BEFORE" ] || [ "$(version_at "$PUSH_BEFORE")" != "$(version_at "$SHA")" ]; then REBUILD=push; fi
  fi
fi
HEROES=$(FILTER=--diff-filter=AM changed 'world/heroes/*/hero.json' | awk -F/ '{ print $3 }' | grep -E -x '[a-z0-9-]+' | sort -u | tr '\n' ' ')

# The app's own list of push paths: one list, so the wait for the app deploy and the deploy itself agree.
APP_PATHS=$(sed -n "s/^ *paths: *\[\(.*\)\] *$/\1/p" "$APP_WORKFLOW" 2> /dev/null | head -1 | tr ',' '\n' | tr -d " '\"" | grep .)
APP=true
if [ -n "$APP_PATHS" ]; then
  SPECS=()
  while read -r p; do SPECS+=(":(glob)$p"); done <<< "$APP_PATHS"
  [ -n "$(changed "${SPECS[@]}" | head -1)" ] || APP=
fi

echo "mode=$MODE"
echo "tiles=${TILES% }"
echo "heroes=${HEROES% }"
echo "app=$APP"
echo "rebuild=$REBUILD"
echo "before=$BEFORE"
