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
  go)
    mkdir shop && mv shop.go shop/ && cp "$here/checks/check.go" main.go
    printf 'module check\n\ngo 1.24\n' > go.mod
    export GOFLAGS=-p=4 GOTOOLCHAIN=local
    with go -- go vet ./...
    with go -- go run .
    ;;
  rust)
    mkdir examples && cp "$here/checks/check.rs" examples/check.rs
    export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$root/.blood/clients-rust} CARGO_BUILD_JOBS=4
    with cargo rustc clippy gcc -- cargo clippy --quiet --all-targets -- -D warnings
    with cargo rustc gcc -- cargo run --quiet --example check
    ;;
  blood)
    mkdir -p shop check && mv shop.blood shop/ && cp "$here/checks/check.blood.txt" check/main.blood
    http='Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }'
    echo "Package { name: \"shop\", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler], deps: [$http] }" > shop/package.blood
    echo "Package { name: \"check\", entry: \"check.main\", deps: [$http, Dep { name: \"shop\", source: .Path { path: \"../shop\" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }] }" > check/package.blood
    toolchain=$(sed -n 's/^ *toolchain: "\(.*\)".*/\1/p' "$root/workspace.blood")
    cat > workspace.blood <<WORKSPACE
Workspace {
    members: ["shop", "check"]
    toolchain: "$toolchain"
    grants: [
        Grant { via: ["http", "schedule"], caps: [.Clock] }
        Grant { via: ["http", "tls"], caps: [.Fs] }
        Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
WORKSPACE
    blood pkg lock
    blood pkg fetch
    blood check --all-errors
    blood build --dev check.main -o check.bin
    ./check.bin
    ;;
  ruby)
    cp "$here/checks/check.rb" .
    with ruby -- ruby -wc shop.rb check.rb
    with ruby -- ruby -w check.rb
    ;;
  php)
    cp "$here/checks/check.php" .
    with php phpstan -- phpstan analyse --no-progress --memory-limit 1G --level 9 shop.php
    with php -- php -d error_reporting=-1 -d display_errors=1 check.php
    ;;
  csharp)
    cp "$here/checks/check.cs" Program.cs
    cat > check.csproj <<'PROJECT'
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
    <InvariantGlobalization>true</InvariantGlobalization>
  </PropertyGroup>
</Project>
PROJECT
    export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_CLI_HOME=$work
    with dotnet-sdk_10 -- dotnet run -maxcpucount:2
    ;;
  *)
    echo "no check for $language" >&2
    exit 2
    ;;
esac
echo "ok $language"
