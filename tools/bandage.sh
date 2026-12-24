#!/usr/bin/env bash
# Runs bandage, which finds dead code, unused dependencies, import cycles and repeated code.
#
#   bash tools/bandage.sh          the whole repo
#   bash tools/bandage.sh audit    only what this branch made worse
#
# The first run builds bandage. It needs `blood` and Clang: `nix develop -c bash tools/bandage.sh`.
set -euo pipefail

commit=2ebdeb69a04d80cc66ac1bede258b6f5dc120fa0
dir="${XDG_CACHE_HOME:-$HOME/.cache}/hyper-blood/bandage-$commit"

if [ ! -x "$dir/bandage" ]; then
  mkdir -p "$dir"
  # The hash of the commit covers every file, so the pin needs no checksum beside it.
  git -C "$dir" init -q
  git -C "$dir" fetch -q --depth 1 https://github.com/anveld-dev/bandage.git "$commit"
  git -C "$dir" checkout -q FETCH_HEAD
  # Blood takes the toolchain from the package.blood of bandage, so a move of this repo to another Blood does not change it.
  (cd "$dir" && blood pkg fetch && blood build --release) >&2
fi

exec "$dir/bandage" "$@"
