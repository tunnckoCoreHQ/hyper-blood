#!/usr/bin/env bash
# The parts of blood.yml. None of them runs something from the new Blood.
#
#   find                                             writes the outputs `version` and `noble`, which are empty when the
#                                                    repo has both. Waits for noble-blood when the Blood is new
#   pack                                             the only part for the job `verify`: writes the outputs
#                                                    `lock`, `rsa` and `rewrite`, which `open` takes
#   open      VERSION, NOBLE, LOCK, RSA, REWRITE     makes the move and lands it
#   approve   PR, COMMIT, APPROVER_TOKEN             approves it
#   report    VERSION, NOBLE, VERIFY, LAND, FAILURE
#                                                    opens, updates, or closes the issue about a move that failed
set -euo pipefail

# What every move changes. `blood rewrite` can change more, and `take_rewrite` judges that.
files=(README.md docs/guide/install.md package.lock pkg/hyper/unaudited/taken.blood pkg/hyper_noble/package.blood workspace.blood)
body=$RUNNER_TEMP/body.md
rewritten=$RUNNER_TEMP/rewritten.txt
# The diff of a rewrite, in bytes, without the lines around a change.
limit=65536

find_move() {
  local version noble blood pinned
  version=$(bash tools/move-blood.sh next)
  blood=$(sed -n 's/^ *toolchain: "\(.*\)".*/\1/p' workspace.blood)
  pinned=$(sed -n 's/.*noble-blood\.git", [a-z]*: "\([^"]*\)".*/\1/p' pkg/hyper_noble/package.blood | head -n 1)
  noble=$(bash tools/move-blood.sh noble "${version:-$blood}")

  # noble-blood looks for a new Blood at the same minute, and needs about 10 minutes for its move.
  if [ -n "$version" ]; then
    for _ in {1..50}; do
      if [ -n "$noble" ]; then break; fi
      sleep 30
      noble=$(bash tools/move-blood.sh noble "$version")
    done
    if [ -z "$noble" ]; then echo "::warning::noble-blood has not moved to Blood $version, so the move goes on with the one that is pinned."; fi
  # Without a new Blood, only a release of noble-blood with other code is a reason to move. After a move to a commit, its
  # release has the same code.
  elif [[ $noble == tag* ]] && [ "$(gh api "repos/tunnckoCoreHQ/noble-blood/compare/$pinned...${noble#* }" --jq '[.files[].filename
    | select(startswith("pkg/") and (endswith("/package.blood") or endswith("_tests.blood") | not))] | length')" != 0 ]; then
    version=$blood
  else
    noble=
  fi
  printf 'version=%s\nnoble=%s\n' "$version" "$noble" | tee -a "$GITHUB_OUTPUT"
}

pack() {
  # A new file has to be in the diff too, so that `take_rewrite` sees and refuses it.
  git add --all --intent-to-add
  {
    echo "lock=$(gzip -c package.lock | base64 -w 0)"
    echo "rsa=$(gzip -c pkg/hyper/unaudited/taken.blood | base64 -w 0)"
    echo "rewrite=$(git diff --binary HEAD -- . "${files[@]/#/:!}" | gzip -c | base64 -w 0)"
  } >> "$GITHUB_OUTPUT"
}

# Applies the diff of `blood rewrite`, which code of the new release made, and refuses all that is not a small
# change to Blood code. Git says what changed, not the diff. See lat.md/development.md.
take_rewrite() {
  local patch=$RUNNER_TEMP/rewrite.patch raw refused size
  : > "$rewritten"
  base64 -d <<< "$REWRITE" | gunzip > "$patch"
  if [ ! -s "$patch" ]; then return; fi

  git apply --index "$patch"
  raw=$(git diff --cached --raw --no-renames HEAD)
  # Only changed files, which keep their mode. The rights of a package are in its manifest, so that is refused too.
  refused=$(
    grep -vE $'^:100644 100644 [0-9a-f]+ [0-9a-f]+ M\t(pkg|examples|bench)/[A-Za-z0-9_/-]+\\.blood$' <<< "$raw" || true
    grep -E $'[\t/](package|workspace)\\.blood$' <<< "$raw" || true
  )
  if [ -n "$refused" ]; then
    echo "::error::The rewrite is refused, because it changes more than Blood code: $(cut -f 2 <<< "$refused" | sort -u | paste -sd ' ')"
    exit 1
  fi
  size=$(git diff --cached -U0 HEAD | wc -c)
  if [ "$size" -gt "$limit" ]; then
    echo "::error::The rewrite is refused, because its diff has $size bytes, and $limit is the limit."
    exit 1
  fi
  git diff --cached --name-only HEAD > "$rewritten"
}

open() {
  local changed title old intro
  old=$(sed -n 's/^ *toolchain: "\(.*\)".*/\1/p' workspace.blood)
  title="chore: move to Blood $VERSION"
  intro="[Blood $VERSION](https://github.com/anomalyco/blood/releases/tag/v$VERSION) is out, and the repo works with it"
  if [ "$old" = "$VERSION" ]; then
    title="chore: move to noble-blood ${NOBLE#* v}"
    intro="[noble-blood ${NOBLE#* v}](https://github.com/tunnckoCoreHQ/noble-blood/releases/tag/${NOBLE#* }) is out, and the repo works with it"
  fi

  take_rewrite
  bash tools/move-blood.sh pin "$VERSION" "$NOBLE"
  base64 -d <<< "$LOCK" | gunzip > package.lock
  base64 -d <<< "$RSA" | gunzip > pkg/hyper/unaudited/taken.blood

  mapfile -t -O "${#files[@]}" files < "$rewritten"
  changed="\`blood rewrite\` changed no code."
  if [ -s "$rewritten" ]; then changed="\`blood rewrite\` changed $(sed 's/.*/`&`/' "$rewritten" | paste -sd, | sed 's/,/, /g')."; fi

  cat > "$body" << BODY
$intro. The workflow \`blood\` made this move, after every check of \`ci\` passed on it.

It changes the pins of Blood and of noble-blood, the lock of the packages, the RSA code that is copied from Blood, and the version in the docs. noble-blood: ${NOBLE:-no change}. $changed It releases nothing.

Do not push to this branch, because the next run writes it again.
BODY
  bash .depot/land.sh open blood/update "$title" "$body" "${files[@]}"
}

report() {
  local failure step errors
  if [ "$VERIFY" != failure ] && [ "$LAND" != failure ]; then
    bash .depot/land.sh passed hyper-blood-move
    return
  fi

  failure=$(base64 -d <<< "$FAILURE")
  step=$(head -n 1 <<< "$failure")
  errors=$(tail -n +2 <<< "$failure")

  cat > "$body" << BODY
The workflow \`blood\` tried to move this repo to [Blood $VERSION](https://github.com/anomalyco/blood/releases/tag/v$VERSION), and it failed.

- **noble-blood:** ${NOBLE:-the one that is pinned, because none names this Blood yet. A package for an older Blood can fail to build. Then look at the move in [noble-blood](https://github.com/tunnckoCoreHQ/noble-blood/issues) first}
- **Failed step:** \`${step:-the setup}\`
- **Run:** $DEPOT_JOB_URL

\`\`\`\`text
${errors:-See the log of the run.}
\`\`\`\`

## What to do next

1. Make the move on a branch: \`tools/move-blood.sh pin $VERSION\`, then \`nix develop -c tools/move-blood.sh lock\`, then \`nix develop -c tools/move-blood.sh rewrite\`. Run the failed step again.
2. Read \`UPGRADE.md\` of the release. When it names the change, fix the code here.
3. When it does not, reduce the failure to the smallest example that still fails. When Blood is at fault, file it at anomalyco/blood as \`tunnckoCore\`, with the note of the \`full-comms\` skill, and link it here.

The workflow tries again every 12 hours. It updates this issue, and closes it when a run passes.
BODY
  bash .depot/land.sh issue hyper-blood-move "Blood $VERSION does not work here yet" "$body"
}

approve() {
  mapfile -t -O "${#files[@]}" files < "$rewritten"
  bash .depot/land.sh approve "$PR" "$COMMIT" "${files[@]}"
}

case "$1" in
  find) find_move ;;
  pack) pack ;;
  open) open ;;
  approve) approve ;;
  report) report ;;
esac
