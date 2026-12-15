#!/bin/bash
# Land reviewed, CI-green PRs one at a time: update the branch from main, wait for checks, squash-merge.
# Usage: tools/ops/land-prs.sh <pr> [<pr> ...]
# A PR that turns CONFLICTING is reported and skipped: merge main into its branch, resolve, push, run again.
# A failed check is rerun once after its run finishes (CI flakes such as apt exit 100 in the browser install);
# a second failure is reported.
REPO=${REPO:-asigdel29/kathmandu}
state() { gh pr view "$1" --repo "$REPO" --json mergeable,mergeStateStatus --jq '"\(.mergeable)/\(.mergeStateStatus)"'; }
# Prints the run id of a failed check, but only when no check is still pending (a running run cannot be rerun).
failed_run() {
  gh pr checks "$1" --repo "$REPO" --json bucket,link --jq 'if any(.[]; .bucket == "pending") then empty
    else ([.[] | select(.bucket == "fail") | .link | capture("runs/(?<r>[0-9]+)").r][0] // empty) end' 2>/dev/null
}
for n in "$@"; do
  reran=""
  for attempt in 1 2 3 4; do
    st=$(state "$n")
    case "$st" in
      MERGEABLE/CLEAN)
        gh pr merge "$n" --repo "$REPO" --squash --delete-branch >/dev/null 2>&1 && echo "PR #$n merged" || echo "PR #$n merge command failed"
        sleep 25; break ;;
      MERGEABLE/BEHIND|MERGEABLE/BLOCKED|MERGEABLE/UNSTABLE|UNKNOWN/UNKNOWN)
        [ "$st" = "MERGEABLE/BEHIND" ] && gh pr update-branch "$n" --repo "$REPO" >/dev/null 2>&1 && sleep 30
        for i in $(seq 1 24); do
          sleep 20
          st=$(state "$n")
          { [ "$st" = "MERGEABLE/CLEAN" ] || [ "$st" = "MERGEABLE/BEHIND" ] || [ "$st" = "CONFLICTING/DIRTY" ]; } && break
          run=$(failed_run "$n")
          if [ -n "$run" ]; then
            if [ -z "$reran" ]; then
              reran=1; gh run rerun "$run" --repo "$REPO" --failed >/dev/null 2>&1; echo "PR #$n: reran the failed jobs of run $run"; sleep 60
            else
              echo "PR #$n: checks failed again after a rerun -> fix the branch"; break 2
            fi
          fi
        done ;;
      CONFLICTING/*)
        echo "PR #$n CONFLICTING -> merge main into the branch and resolve"; break ;;
      *) echo "PR #$n state $st"; sleep 20 ;;
    esac
  done
done
gh pr list --repo "$REPO" --json number,mergeable,mergeStateStatus --jq '.[] | "open PR #\(.number) \(.mergeable)/\(.mergeStateStatus)"'
