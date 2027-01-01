#!/usr/bin/env bash
# Runs bandage, which finds dead code, unused dependencies, import cycles and repeated code.
#
#   bash tools/bandage.sh          the whole repo
#   bash tools/bandage.sh audit    only what this branch made worse
#
# The first run builds bandage. It needs `blood` and Clang: `nix develop -c bash tools/bandage.sh`.
set -euo pipefail

commit=8e2e48f775c563e68579bd033430e0684ea60164
# The version of Blood is in the name, because a new one has to build it again.
version=$(sed -n 's/^ *toolchain: "\(.*\)".*/\1/p' "$(dirname "$0")/../workspace.blood")
dir="${XDG_CACHE_HOME:-$HOME/.cache}/hyper-blood/bandage-$commit-$version"

if [ ! -x "$dir/bandage" ]; then
  mkdir -p "$dir"
  # The hash of the commit covers every file, so the pin needs no checksum beside it.
  git -C "$dir" init -q
  git -C "$dir" fetch -q --depth 1 https://github.com/anveld-dev/bandage.git "$commit"
  git -C "$dir" checkout -qf FETCH_HEAD
  # Blood wants a source in each grant since 0.0.27, and this commit has none.
  sed -i 's/Grant { via:/Grant { source: .Blood, via:/' "$dir/package.blood"
  # A watcher needs the C library since 0.0.29, and two functions of this commit do not say so.
  sed -i -E '/^priv fn (misses_some|warn_once)\(/s/needs \{ /needs { std.os.Libc, /' "$dir/main.blood"
  # Bandage builds with the Blood of this repo, because Blood builds only with a toolchain that is installed, and
  # its packages have to come from the same release. So it does not matter which one its package.blood pins.
  (cd "$dir" && export BLOOD_TOOLCHAIN=local &&
    blood pkg update && blood pkg fetch && blood build --release) >&2
fi

exec "$dir/bandage" "$@"
