#!/usr/bin/env bash
# Opens a pull request with the new card result written by quant/record_result.py. Does nothing if nothing changed.
set -euo pipefail
git diff --quiet -- src/data/track-results.json && { echo "No card change."; exit 0; }
branch="results/$1-$(date -u +%Y%m%d%H%M)"
git config user.name "radar-results[bot]"; git config user.email "radar-results@users.noreply.github.com"
git checkout -q -b "$branch"; git add src/data/track-results.json
git commit -qm "Record test result: $1"; git push -q "https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git" "$branch"
gh api -X POST "repos/$GITHUB_REPOSITORY/pulls" -f title="Record test result: $1" -f head="$branch" -f base=main -f body="Automatic card update from workflow run $GITHUB_RUN_ID. Numbers come from the run's report; the wording is a fixed template." --jq .html_url
# Data-only change (one generated JSON file): merge it so the card updates without anyone remembering to.
gh pr merge "$branch" --squash --delete-branch || echo "Card PR opened but not merged; merge it by hand."
