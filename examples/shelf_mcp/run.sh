#!/usr/bin/env bash
# Runs check.ts against a built shelf with a new file, and stops it. It needs Bun and npx. PORT is 8080 when it is not set.
#
#   nix develop -c examples/shelf_mcp/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'kill $(jobs -p) 2> /dev/null || true; rm -rf "$out"' EXIT
blood build --dev shelf_mcp.main -o "$out/shelf"

export SHELF="$out/shelf" SHELF_URL="http://127.0.0.1:${PORT:-8080}" SHELF_DB="$out/shelf.db"
SHELF_TOKEN=$(head -c 32 /dev/urandom | base64)
SHELF_PASSWORD=$(head -c 32 /dev/urandom | base64)
export SHELF_TOKEN SHELF_PASSWORD
"$SHELF" serve --port "${PORT:-8080}" &
timeout 10 sh -c 'until curl -sf "$SHELF_URL/books" > /dev/null; do sleep 0.1; done'
# Another folder, because Bun fetches the pinned SDK only where no node_modules is.
cp examples/shelf_mcp/check.ts "$out"
(cd "$out" && bun check.ts)
