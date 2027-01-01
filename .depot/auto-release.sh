#!/usr/bin/env bash
# The parts of auto-release.yml, which releases `master` every 12 hours.
#
#   plan        Prints the outputs `old` and `version` when a commit since the last release changed
#               something that a user gets. Only those commits decide the version: a `feat` or a
#               breaking change raises the minor version, anything else the patch. The output `held`
#               names the open issues with the label "hold release", and is empty without one.
#   open        OLD, VERSION, HELD. Writes the version into the packages and the docs, and opens the
#               pull request. With HELD, the pull request gets the label "do not merge" and no auto-merge.
#   published   VERSION. Waits for the GitHub release that release.yml makes after the merge, and then
#               for the site, which has to name the version.
#   report      FAILURE. Opens or updates the issue about a release that failed.
set -euo pipefail

body=$RUNNER_TEMP/body.md

# What a user gets, next to the version of Blood in workspace.blood.
shipped=(pkg examples docs site README.md ':!*_tests.blood' ':!*/testdata/*')

plan() {
  local held old current commits subjects bodies minor patch

  # Without an answer from GitHub the script stops here, so it never misses a hold.
  held=$(gh issue list --repo "$GITHUB_REPOSITORY" --state open --label "hold release" --json number --jq 'map("#\(.number)") | join(" ")')

  old=$(git tag --list 'v[0-9]*' --sort=-v:refname | head -n 1)
  old=${old#v}
  current=$(sed -n 's/^ *version: "\(.*\)".*/\1/p' pkg/hyper/package.blood)
  if [ "$current" != "$old" ]; then
    echo "::error::pkg/hyper has the version $current, and the last tag is v$old. So release.yml failed after a merge, or still runs."
    exit 1
  fi

  commits=$(git log --format=%H "v$old..HEAD" -- "${shipped[@]}")
  commits+=" $(git log --format=%H -G'^ *toolchain:' "v$old..HEAD" -- workspace.blood)"
  if [ "$commits" = " " ]; then
    echo "No release. Nothing that a user gets changed since v$old. New commits: $(git rev-list --count "v$old..HEAD")."
    return
  fi

  # shellcheck disable=SC2086
  subjects=$(git log --no-walk --format=%s $commits)
  # shellcheck disable=SC2086
  bodies=$(git log --no-walk --format=%b $commits)
  printf 'Changes since v%s that a user gets:\n%s\n' "$old" "$subjects"

  IFS=. read -r _ minor patch <<< "$old"
  if grep -qE '^feat[(:!]|^[a-z]+(\([^)]*\))?!:' <<< "$subjects" || grep -qE '^BREAKING[ -]CHANGE:' <<< "$bodies"; then
    version=${old%%.*}.$((minor + 1)).0
  else
    version=${old%%.*}.$minor.$((patch + 1))
  fi
  if [ -n "$held" ]; then echo "The release PR only waits, because an open issue with the label \"hold release\" holds the release: $held"; fi
  printf 'old=%s\nversion=%s\nheld=%s\n' "$old" "$version" "$held" | tee -a "$GITHUB_OUTPUT"
}

open() {
  local escaped=${OLD//./\\.} files noble holds="The label \`do not merge\` holds the release."
  sed -i -E "s/^( *version: )\"$escaped\"/\1\"$VERSION\"/" pkg/*/package.blood
  sed -i -E "s/(tag: \"|hyper-blood@)v$escaped\b/\1v$VERSION/g" README.md docs/guide/*.md
  # The install page names the noble-blood of the release, and not the one that `master` moved to since.
  noble=$(sed -n 's/.*noble-blood\.git", [a-z]*: "\([^"]*\)".*/\1/p' pkg/hyper/package.blood | head -n 1)
  sed -i "s/noble-blood@[^ ]*/noble-blood@$noble/" docs/guide/*.md
  # This release has what the page had to say about the time before it.
  sed -i '/^These commands need a release of Hyper after /,+1d' docs/guide/install.md
  mapfile -t files < <(git diff --name-only)
  if [ -n "$HELD" ]; then
    holds="**This release waits for $HELD.** The label \`do not merge\` holds it. The next run after that issue is closed takes the label away and releases."
  fi

  cat > "$body" << BODY
The merge of this pull request releases hyper-blood $VERSION. The workflow \`auto-release\` made it, because \`master\` has changes since $OLD.

It writes the version into the packages and into the install steps. [These changes](https://github.com/$GITHUB_REPOSITORY/compare/v$OLD...master) go out with it.

$holds Do not push to this branch, because the next run writes it again.
BODY
  printf '%s\n' "${files[@]}" > "$RUNNER_TEMP/files.txt"
  HOLD=$([ -n "$HELD" ] && echo on || echo off) bash .depot/land.sh open release/master "chore: release hyper-blood $VERSION" "$body" "${files[@]}"
}

approve() {
  local files
  mapfile -t files < "$RUNNER_TEMP/files.txt"
  bash .depot/land.sh approve "$PR" "$COMMIT" "${files[@]}"
}

published() {
  local url= site=https://hyper-blood.wgw.lol/version.json
  for _ in {1..80}; do
    url=${url:-$(gh release view "v$VERSION" --repo "$GITHUB_REPOSITORY" --json url --jq .url 2> /dev/null || true)}
    if [ -n "$url" ] && [ "$(curl -fsS "$site" | jq -r .version)" = "$VERSION" ]; then
      echo "$url"
      return
    fi
    sleep 15
  done
  echo "::error::The pull request is merged, but after 20 minutes ${url:+the site does not have }${url:-the release v$VERSION is not there}. See the run of release.yml on master."
  exit 1
}

report() {
  local failure step errors
  failure=$(base64 -d <<< "$FAILURE")
  step=$(head -n 1 <<< "$failure")
  errors=$(tail -n +2 <<< "$failure")

  cat > "$body" << BODY
The workflow \`auto-release\` could not release \`master\`.

- **Failed step:** \`${step:-the setup}\`
- **Run:** $DEPOT_JOB_URL

\`\`\`\`text
${errors:-See the log of the run.}
\`\`\`\`

Fix the cause. The workflow tries again every 12 hours. It updates this issue, and closes it when a run passes.
BODY
  bash .depot/land.sh issue hyper-blood-release "The automatic release failed" "$body"
}

case "$1" in
  plan | open | approve | published | report) "$1" ;;
esac
