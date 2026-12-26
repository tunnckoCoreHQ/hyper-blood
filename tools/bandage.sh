#!/usr/bin/env bash
# Runs bandage, which finds dead code, unused dependencies, import cycles and repeated code.
#
#   bash tools/bandage.sh          the whole repo
#   bash tools/bandage.sh audit    only what this branch made worse
#
# The first run builds bandage. It needs `blood` and Clang: `nix develop -c bash tools/bandage.sh`.
set -euo pipefail

commit=8e2e48f775c563e68579bd033430e0684ea60164
dir="${XDG_CACHE_HOME:-$HOME/.cache}/hyper-blood/bandage-$commit"

if [ ! -x "$dir/bandage" ]; then
  mkdir -p "$dir"
  # The hash of the commit covers every file, so the pin needs no checksum beside it.
  git -C "$dir" init -q
  git -C "$dir" fetch -q --depth 1 https://github.com/anveld-dev/bandage.git "$commit"
  git -C "$dir" checkout -q FETCH_HEAD
  # Bandage builds with the Blood that its own package.blood pins, so a move of this repo does not change it.
  # The variable says that this pin is trusted. Without it, a new Blood refuses a pin that is too old.
  (cd "$dir" && BLOOD_TOOLCHAIN=$(sed -n 's/^ *toolchain: "\(.*\)".*/\1/p' package.blood) && export BLOOD_TOOLCHAIN &&
    blood pkg fetch && blood build --release) >&2
fi

exec "$dir/bandage" "$@"
