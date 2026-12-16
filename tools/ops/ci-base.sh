#!/bin/bash
# Prints the commit a CI run compares its checkout with, to find what the run changed.
#
# Usage: tools/ops/ci-base.sh <event name> [<commit before the push>]
#
# For a pull request the checkout is the merge of the branch into the base branch as it is NOW, and that merge's
# first parent is the base. The base recorded on the pull request is older: it is the base at the last push, so
# a diff against it also lists what other pull requests have landed since (and the scope check then fails a
# branch that is only behind). For a push the base is the commit before the push.
# Prints nothing when there is no usable base (a first push, a shallow checkout): the caller then runs everything.
set -u
EVENT=${1:-}
BEFORE=${2:-}
if [ "$EVENT" = pull_request ]; then
  git rev-parse -q --verify 'HEAD^2' > /dev/null 2>&1 && git rev-parse 'HEAD^1' && exit 0
  exit 0
fi
case "$BEFORE" in ''|0000000000000000000000000000000000000000) exit 0 ;; esac
git cat-file -e "$BEFORE^{commit}" 2> /dev/null && echo "$BEFORE"
exit 0
