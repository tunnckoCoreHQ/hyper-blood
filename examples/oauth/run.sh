#!/usr/bin/env bash
# Starts the provider of examples/id on port 4000 and the app of examples/oauth on port 8080, which signs
# people in there. Open http://localhost:8080 and sign in with any name and the password "demo".
#
#   examples/oauth/run.sh          until Ctrl+C
#   examples/oauth/run.sh check    runs check.ts against the two, and stops them (needs Bun)
set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'kill $(jobs -p) 2> /dev/null || true; rm -rf "$out"' EXIT
blood build --dev id.main -o "$out/id"
blood build --dev oauth.main -o "$out/oauth"

"$out/id" &
OIDC_ISSUER=http://localhost:4000 OIDC_JWKS=http://localhost:4000/oauth/jwks OIDC_ALG=ES256 \
  OIDC_CLIENT_ID=web OIDC_CLIENT_SECRET=not-a-secret-because-it-is-in-the-repo "$out/oauth" &

if [ "${1:-}" = check ]; then bun examples/oauth/check.ts; else wait; fi
