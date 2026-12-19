#!/usr/bin/env bash
# Publishes one finished test's card text to the research-results branch. The site reads that branch live,
# so no pull request, merge or deploy is needed. Fails loudly (red workflow run) if it cannot publish.
set -euo pipefail
test="$1"; src="research-output/card-$test.json"
remote="${PUBLISH_REMOTE:-https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git}"
export GIT_AUTHOR_NAME="radar-results[bot]" GIT_AUTHOR_EMAIL="radar-results@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
for attempt in 1 2 3 4; do
  dir="$(mktemp -d)"
  if git ls-remote --exit-code --heads "$remote" research-results >/dev/null 2>&1; then
    git clone -q --depth 1 --branch research-results "$remote" "$dir"
  else
    git -C "$dir" init -q -b research-results; git -C "$dir" remote add origin "$remote"
  fi
  mkdir -p "$dir/cards"; cp "$src" "$dir/cards/$test.json"
  git -C "$dir" add cards
  if git -C "$dir" diff --cached --quiet; then echo "No change."; exit 0; fi
  git -C "$dir" commit -qm "Card result: $test"
  if git -C "$dir" push -q origin research-results; then echo "Published $test."; exit 0; fi
  sleep $((attempt * 3))   # another test pushed at the same moment: re-clone and try again
done
echo "Could not publish the $test card result." >&2; exit 1
