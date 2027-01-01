#!/usr/bin/env bash
# How a workflow lands a change of its own, with nobody in between, and how it reports a failure.
#
#   land.sh open <branch> <title> <body file> <file>...
#       Commits the files as they are in the checkout, opens or updates the one pull request of the
#       branch, and turns on auto-merge. Writes the outputs `pr` and `commit`. With HOLD=on, the pull
#       request gets the label "do not merge" in place of auto-merge. With HOLD=off, that label goes
#       when this bot put it there. The one of a person stays.
#   land.sh approve <pr> <commit> <file>...
#       Approves the pull request with APPROVER_TOKEN, the other account that the branch rules want.
#       Only a pull request of this bot, only at that commit, and only when it changes no other file.
#       Writes the output `approved`, which stays empty without that token.
#   land.sh wait <pr>
#       Waits until the pull request is merged. Fails when a check of it fails, when it closes, when the
#       merge queue puts it out, and after 40 minutes. The label "do not merge" is no failure: a person
#       holds the pull request, so the step ends. Writes the output `merged` after a merge.
#   land.sh issue <name> <title> <body file>
#       Opens or updates the one open issue with that name.
#   land.sh passed <name>
#       Closes that issue, if there is one.
#
# GH_TOKEN is the token of the workflow.
set -euo pipefail

repo=repos/$GITHUB_REPOSITORY
base=master
bot='depot-code-access[bot]'
label='do not merge'

open_pr() { # open_pr <branch> <jq path>
  gh api "$repo/pulls?state=open&base=$base&head=$GITHUB_REPOSITORY_OWNER:$1" --jq ".[] | select(.user.login == \"$bot\") | $2"
}

hold() {
  gh api "$repo/issues/$1/labels" -f "labels[]=$label" --jq '"Labels: " + (map(.name) | join(", "))'
  if [ "$(gh api "$repo/pulls/$1" --jq '.auto_merge != null')" = true ]; then
    gh pr merge "$1" --repo "$GITHUB_REPOSITORY" --disable-auto
  fi
}

let_go() {
  local by
  if [ "$(gh api "$repo/issues/$1" --jq "any(.labels[]; .name == \"$label\")")" != true ]; then return; fi
  by=$(gh api --paginate "$repo/issues/$1/events" --jq ".[] | select(.event == \"labeled\" and .label.name == \"$label\") | .actor.login" | tail -n 1)
  if [ "$by" = "$bot" ]; then
    gh api -X DELETE "$repo/issues/$1/labels/${label// /%20}" --jq '"Labels: " + (map(.name) | join(", "))'
  else
    echo "::warning::$by put the label \"$label\" on the pull request $1, so it stays."
  fi
}

open() {
  local branch=$1 title=$2 body=$3 tree commit number
  shift 3

  tree=$(for file in "$@"; do
    jq -n --arg path "$file" --rawfile content "$file" '{path: $path, mode: "100644", type: "blob", content: $content}'
  done | jq -s --arg base "$GITHUB_SHA" '{base_tree: $base, tree: .}' | gh api "$repo/git/trees" --input - --jq .sha)

  # Before the branch moves, because an approval and auto-merge of an earlier run can still be there.
  number=$(open_pr "$branch" .number)
  if [ "${HOLD:-}" = on ] && [ -n "$number" ]; then hold "$number"; fi

  # A run that finds its own change again keeps the commit, and with it the checks and the approval.
  # GitHub signs a commit that the API makes. The branch moves only once, because GitHub closes a
  # pull request that is without a change for a moment.
  commit=$(open_pr "$branch" .head.sha)
  if [ -z "$commit" ] || [ "$(gh api "$repo/git/commits/$commit" --jq .tree.sha)" != "$tree" ]; then
    commit=$(gh api "$repo/git/commits" -f message="$title" -f tree="$tree" -f "parents[]=$GITHUB_SHA" --jq .sha)
    if gh api "$repo/git/ref/heads/$branch" --silent 2> /dev/null; then
      gh api -X PATCH "$repo/git/refs/heads/$branch" -f sha="$commit" -F force=true --jq .ref
    else
      gh api "$repo/git/refs" -f ref="refs/heads/$branch" -f sha="$commit" --jq .ref
    fi
  fi

  if [ -n "$number" ]; then
    gh api -X PATCH "$repo/pulls/$number" -f title="$title" -F body=@"$body" --jq .html_url
  else
    number=$(gh api "$repo/pulls" -f title="$title" -F body=@"$body" -f head="$branch" -f base="$base" --jq .number)
  fi
  echo "https://github.com/$GITHUB_REPOSITORY/pull/$number at $commit"
  printf 'pr=%s\ncommit=%s\n' "$number" "$commit" >> "$GITHUB_OUTPUT"

  if [ "${HOLD:-}" = on ]; then
    hold "$number"
    return
  fi
  if [ "${HOLD:-}" = off ]; then let_go "$number"; fi
  gh pr merge "$number" --repo "$GITHUB_REPOSITORY" --squash --auto
}

# The approval names the commit, so it never covers a later push. GitHub shows a push on the pull
# request a moment late, and a push that it has not processed yet drops the approval, so the step
# checks that the approval holds.
approve() {
  local pr=$1 commit=$2 head changed review state
  shift 2

  for _ in {1..30}; do
    head=$(gh api "$repo/pulls/$pr" --jq "select(.user.login == \"$bot\" and .base.ref == \"$base\" and .head.repo.full_name == \"$GITHUB_REPOSITORY\") | .head.sha")
    if [ "$head" = "$commit" ]; then break; fi
    sleep 2
  done
  if [ "$head" != "$commit" ]; then
    echo "::error::Not approved, because the pull request $pr is not at the commit $commit that this run made."
    exit 1
  fi

  changed=$(gh api --paginate "$repo/pulls/$pr/files" --jq '.[] | .filename, (.previous_filename // empty)' | grep -vxF "$(printf '%s\n' "$@")" || true)
  if [ -n "$changed" ]; then
    echo "::error::Not approved, because the pull request $pr changes other files too: ${changed//$'\n'/ }"
    exit 1
  fi

  if [ -z "${APPROVER_TOKEN:-}" ]; then
    echo "::warning::Not approved, because this run has no secret OLSTENLARCK_HQ_PAT. The pull request $pr waits for an approval. See lat.md/development.md."
    return
  fi
  review=$(GH_TOKEN=$APPROVER_TOKEN gh api "$repo/pulls/$pr/reviews" -f event=APPROVE -f commit_id="$commit" --jq .id)
  sleep 10
  state=$(gh api "$repo/pulls/$pr/reviews/$review" --jq .state)
  echo "The approval of $commit on #$pr is $state."
  [ "$state" = APPROVED ]
  echo "approved=true" >> "$GITHUB_OUTPUT"
}

wait_for_merge() {
  local pr=$1 state failed out=0
  for _ in {1..160}; do
    # shellcheck disable=SC2016
    state=$(gh api graphql -F owner="$GITHUB_REPOSITORY_OWNER" -F name="${GITHUB_REPOSITORY#*/}" -F pr="$pr" -f query='
      query($owner: String!, $name: String!, $pr: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $pr) {
        state isInMergeQueue autoMergeRequest { enabledAt } headRefOid } } }' --jq '.data.repository.pullRequest
        | if .state != "OPEN" then .state elif .isInMergeQueue or .autoMergeRequest != null then "WAITING \(.headRefOid)" else "OUT" end') || state=UNKNOWN
    case $state in
      MERGED)
        echo "The pull request $pr is merged."
        echo "merged=true" >> "$GITHUB_OUTPUT"
        return
        ;;
      CLOSED)
        echo "::error::Somebody closed the pull request $pr."
        exit 1
        ;;
      OUT)
        # A pull request goes from auto-merge into the queue in two steps, so one look is not enough.
        out=$((out + 1))
        if [ "$out" -ge 3 ]; then
          echo "::error::The merge queue put the pull request $pr out. Its page has the failed check."
          exit 1
        fi
        ;;
      WAITING*)
        out=0
        failed=$(gh api --paginate "$repo/commits/${state#* }/check-runs" --jq '.check_runs[] | select(.conclusion == "failure" or .conclusion == "timed_out") | .name') || failed=
        if [ "$failed" = "hold / label" ]; then
          if [ "$(gh api "$repo/issues/$pr" --jq "any(.labels[]; .name == \"$label\")")" = true ]; then
            echo "::warning::The label \"$label\" holds the pull request $pr."
            return
          fi
          # The label is gone, and its check has not run again yet.
          failed=
        fi
        if [ -n "$failed" ]; then
          echo "::error::A check of the pull request $pr failed: ${failed//$'\n'/, }"
          exit 1
        fi
        ;;
    esac
    sleep 15
  done
  echo "::error::The pull request $pr is not merged after 40 minutes."
  exit 1
}

open_issue() { # The first line of its body has the name. Only an issue of the bot counts.
  gh api --paginate "$repo/issues?state=open" --jq ".[] | select(.pull_request == null and .user.login == \"$bot\" and (.body // \"\" | startswith(\"<!-- $1 -->\"))) | .number" | head -n 1
}

issue() {
  local name=$1 title=$2 body number
  body="<!-- $name -->"$'\n'"$(cat "$3")"
  number=$(open_issue "$name")
  if [ -n "$number" ]; then
    gh api -X PATCH "$repo/issues/$number" -f title="$title" -f body="$body" --jq .html_url
  else
    gh api "$repo/issues" -f title="$title" -f body="$body" --jq .html_url
  fi
}

passed() {
  local number
  number=$(open_issue "$1")
  if [ -n "$number" ]; then
    gh api "$repo/issues/$number/comments" -f body="A later run passed: $DEPOT_JOB_URL" --jq .html_url
    gh api -X PATCH "$repo/issues/$number" -f state=closed -f state_reason=completed --jq .html_url
  fi
}

case "${1:-}" in
  open | approve | issue | passed) "$@" ;;
  wait) wait_for_merge "$2" ;;
  *)
    sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//;p}' "$0" >&2
    exit 2
    ;;
esac
