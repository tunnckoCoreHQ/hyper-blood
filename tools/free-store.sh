#!/usr/bin/env bash
# Deletes what Blood and tools/check-docs keep in the cache for one checkout. Run it before `git worktree remove`:
#
#   bash tools/free-store.sh           this checkout
#   bash tools/free-store.sh <path>    a checkout that is already gone, by its absolute path
#
# Blood writes the path of the checkout into the file `origin` of each store. The packages and the
# objects belong to all checkouts, so they stay, and `blood cache prune` limits them.
set -euo pipefail

checkout=${1:-$(cd "$(dirname "$0")/.." && pwd -P)}
cache=${XDG_CACHE_HOME:-$HOME/.cache}

free() {
  du -sh "$1"
  rm -rf "$1"
}

for origin in "${BLOOD_CACHE_DIR:-$cache/blood}"/v1/ws/*/origin; do
  if [ -f "$origin" ] && grep -qF "\"physical_path\":\"$checkout\"," "$origin"; then free "$(dirname "$origin")"; fi
done

# The name is the one that check.mjs makes.
docs=$cache/hyper-blood/docs-$(printf %s "$checkout" | sha256sum | cut -c 1-8)
if [ -d "$docs" ]; then free "$docs"; fi
