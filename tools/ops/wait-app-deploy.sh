#!/bin/bash
# Wait until the app that reads the tiles is deployed, before the publish workflow changes the manifest.
#
# Usage: tools/ops/wait-app-deploy.sh      (in a checkout with the full history; `gh` signed in)
#
# A change of the tile format needs the app that reads it live first. The app workflow deploys the app from the
# same pushes, so the script looks at the newest run of that workflow on main:
#   - it passed: go on;
#   - it is not finished: wait for it;
#   - it failed or was cancelled by a person: stop, the manifest is not published;
#   - it is for a commit that the last publish already had: the app did not change since, go on. But when the plan
#     says the app changed (APP_CHANGED=true), the run of this push is not listed yet: wait for it.
# A newer push cancels a deploy that is in progress. The newest run is then the one of the newer push, which has
# this commit in it, so the script follows that one.
# Exit code: 0 go on, 1 the app is not deployed.
#
# Environment: BEFORE (the commit the changes are counted from, `before` of publish-plan.sh), APP_CHANGED,
# REPO (default $GITHUB_REPOSITORY), TRIES (default 90) and WAIT_S (default 20): 30 minutes together.
set -u
REPO=${REPO:-${GITHUB_REPOSITORY:-}}
[ -n "$REPO" ] || { echo "REPO is not set" >&2; exit 2; }
[ -n "${BEFORE:-}" ] || { echo "BEFORE is not set" >&2; exit 2; }
TRIES=${TRIES:-90}
WAIT_S=${WAIT_S:-20}

# Whether commit $1 is BEFORE or older: a deploy of it has nothing that the last publish did not have.
old() { git cat-file -e "$1^{commit}" 2> /dev/null && git merge-base --is-ancestor "$1" "$BEFORE" 2> /dev/null; }

last=
for i in $(seq 1 "$TRIES"); do
  [ "$i" = 1 ] || sleep "$WAIT_S"
  if ! run=$(gh run list --repo "$REPO" --workflow app --branch main --limit 1 --json status,conclusion,headSha --jq '.[0] | select(. != null) | "\(.status) \(.conclusion) \(.headSha)"'); then
    last="the list of runs was not read"; continue
  fi
  if [ -z "$run" ]; then
    [ "${APP_CHANGED:-}" = true ] || { echo "the app workflow has no run on main: nothing to wait for"; exit 0; }
    last="the app deploy of this push is not listed"; continue
  fi
  read -r status conclusion sha <<< "$run"
  if old "$sha"; then
    [ "${APP_CHANGED:-}" = true ] || { echo "the app did not change since the last publish"; exit 0; }
    last="the app deploy of this push is not listed"; continue
  fi
  last="the app deploy of $sha is $status"
  [ "$status" = completed ] || continue
  if [ "$conclusion" = success ]; then echo "app deployed ($sha)"; exit 0; fi
  echo "::error::the app deploy of $sha ended as $conclusion: the manifest is not published. Run the app workflow again, then this one."
  exit 1
done
echo "::error::the app is not deployed after $((TRIES * WAIT_S / 60)) minutes ($last): the manifest is not published"
exit 1
