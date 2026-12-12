#!/usr/bin/env bash
# Creates or updates the one preview comment on a pull request.
# Usage: upsert-preview-comment.sh BODY_FILE [--update-only]
# With --update-only, nothing is posted if the PR has no preview comment yet.
# Needs GH_TOKEN, GITHUB_REPOSITORY and PR_NUMBER. The comment is found by
# the <!-- pr-preview --> marker on its first line.
set -euo pipefail

body_file="$1"
mode="${2:-}"
marker='<!-- pr-preview -->'

ids="$(gh api --paginate \
  "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments?per_page=100" \
  --jq ".[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"${marker}\"))) | .id")"
comment_id="${ids%%$'\n'*}"
body="$(cat "$body_file")"

if [ -n "$comment_id" ]; then
  gh api -X PATCH "repos/${GITHUB_REPOSITORY}/issues/comments/${comment_id}" \
    -f body="$body" > /dev/null
elif [ "$mode" != "--update-only" ]; then
  gh api -X POST "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments" \
    -f body="$body" > /dev/null
fi
