#!/usr/bin/env bash
# The parts of blood.yml that write to GitHub. None of them runs something from the new Blood.
#
#   open      VERSION, LOCK, RSA                     makes the move and lands it
#   approve   PR, COMMIT, APPROVER_TOKEN             approves it
#   report    VERSION, VERIFY, LAND, FAILURE
#                                                    opens, updates, or closes the issue about a move that failed
set -euo pipefail

# All that a move changes.
files=(README.md docs/guide/install.md package.lock pkg/hyper/jose/rsa/taken.blood workspace.blood)
body=$RUNNER_TEMP/body.md

open() {
  bash tools/move-blood.sh pin "$VERSION"
  base64 -d <<< "$LOCK" | gunzip > package.lock
  base64 -d <<< "$RSA" | gunzip > pkg/hyper/jose/rsa/taken.blood

  cat > "$body" << BODY
[Blood $VERSION](https://github.com/anomalyco/blood/releases/tag/v$VERSION) is out, and the repo works with it. The workflow \`blood\` made this move, after every check of \`ci\` passed on it.

It changes the pin, the lock of the packages, the RSA code that is copied from Blood, and the version in the docs. It releases nothing.

Do not push to this branch, because the next run writes it again.
BODY
  bash .depot/land.sh open blood/update "chore: move to Blood $VERSION" "$body" "${files[@]}"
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

- **Failed step:** \`${step:-the setup}\`
- **Run:** $DEPOT_JOB_URL

\`\`\`\`text
${errors:-See the log of the run.}
\`\`\`\`

## What to do next

1. Make the move on a branch: \`tools/move-blood.sh pin $VERSION\`, then \`nix develop -c tools/move-blood.sh lock\`. Run the failed step again.
2. Read \`UPGRADE.md\` of the release. When it names the change, fix the code here.
3. When it does not, reduce the failure to the smallest example that still fails. When Blood is at fault, file it at anomalyco/blood as \`olstenlarck\`, with the note of the \`full-comms\` skill, and link it here.

The workflow tries again every 12 hours. It updates this issue, and closes it when a run passes.
BODY
  bash .depot/land.sh issue hyper-blood-move "Blood $VERSION does not work here yet" "$body"
}

case "$1" in
  open) open ;;
  approve) bash .depot/land.sh approve "$PR" "$COMMIT" "${files[@]}" ;;
  report) report ;;
esac
