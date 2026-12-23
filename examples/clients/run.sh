#!/usr/bin/env bash
# Generates the client of one language, compiles it with the strict compiler of that language,
# and runs a program that calls every operation of the API in this folder and gets each failure.
#
#   nix develop -c examples/clients/run.sh typescript
#
# The toolchain comes from nixpkgs. KEEP=1 keeps the generated files and prints their folder.
set -euo pipefail

language=${1:?usage: run.sh <language>}
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
work=$(mktemp -d)
server=
finish() {
  [ -z "$server" ] || kill "$server" 2> /dev/null || true
  if [ -n "${KEEP:-}" ]; then echo "kept $work"; else rm -rf "$work"; fi
}
trap finish EXIT

with() { # with <packages> -- <command>
  local packages=()
  while [ "$1" != -- ]; do packages+=("nixpkgs#$1"); shift; done
  shift
  nix shell "${packages[@]}" -c "$@"
}

cd "$root"
binary=$root/.blood/clients-example
if [ -z "${BINARY:-}" ]; then
  blood build --dev clients.main -o "$binary"
else
  binary=$BINARY
fi

for _ in 1 2 3 4 5; do
  port=$((20000 + RANDOM % 20000))
  "$binary" serve "$port" 2> "$work/server.log" &
  server=$!
  for _ in $(seq 50); do
    curl -fsS "http://127.0.0.1:$port/ops/health" > /dev/null 2>&1 && break 2
    kill -0 "$server" 2> /dev/null || break
    sleep 0.1
  done
  kill "$server" 2> /dev/null || true
  server=
done
[ -n "$server" ] || { cat "$work/server.log" >&2; echo "the server did not start" >&2; exit 1; }
export BASE_URL=http://127.0.0.1:$port

app=$work/app
mkdir -p "$app"
"$binary" generate "$language" "$app"
cd "$app"

case $language in
  typescript)
    cp "$here/checks/check.ts" .
    with typescript nodejs -- tsc --noEmit --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes \
      --erasableSyntaxOnly --noUnusedLocals --verbatimModuleSyntax --allowImportingTsExtensions \
      --target es2024 --lib es2024,dom,dom.iterable --module preserve check.ts
    echo '{"type":"module"}' > package.json
    with nodejs -- node check.ts
    if command -v bun > /dev/null; then bun check.ts; fi
    ;;
  python)
    cp "$here/checks/check.py" .
    with mypy python3 -- mypy --strict check.py shop.py
    with python3 -- python3 -W error check.py
    ;;
  *)
    echo "no check for $language" >&2
    exit 2
    ;;
esac
echo "ok $language"
