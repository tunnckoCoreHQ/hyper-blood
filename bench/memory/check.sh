#!/usr/bin/env bash
# Looks for keys that stay in memory after a signature, in a release build. It prints the name and the place of a
# leak, never a value. The page lat.md/jose.md says how it works. It runs on Linux with x86-64.
#
#   nix develop -c bash bench/memory/check.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
ulimit -c 0

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
blood build --release --symbols bench_memory.main -o "$out/memory"
node bench/memory/search.mjs "$out/memory"
