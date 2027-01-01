#!/usr/bin/env bash
# Moves the repo to another release of Blood. The workflow blood.yml runs it, and a person can:
#
#   tools/move-blood.sh next              prints the newest release, or nothing when the repo has it
#   tools/move-blood.sh pin [version]     writes the version, the checksum, and the commit of a release
#                                         (the newest one without an argument) into workspace.blood, and
#                                         the version into the README and the install page
#   nix develop -c tools/move-blood.sh lock
#                                         writes package.lock and the copied RSA code again. It needs
#                                         the Blood that `pin` named, so it is a step of its own.
#   nix develop -c tools/move-blood.sh rewrite [version]
#                                         runs `blood rewrite` for every release after that version, which
#                                         is the one of the last commit without an argument. It renames what
#                                         Blood renamed. Run it after `lock`.
#
# `next` and `pin` need `gh`, and run nothing from the release.
set -euo pipefail
cd "$(dirname "$0")/.."

blood=repos/anomalyco/blood
pinned() { sed -n 's/^ *toolchain: "\(.*\)".*/\1/p' "${1:-workspace.blood}"; }

# The newest release that has the archive for Linux. A release gets its files after its tag.
newest() {
  gh api "$blood/releases" --jq '[.[] | select((.draft or .prerelease) | not) | (.tag_name | ltrimstr("v")) as $v
    | select(any(.assets[]; .name == "blood-\($v)-linux-x86_64.tar.gz")) | $v][]' | sort -V | tail -n 1
}

case "${1:-}" in
  next)
    version=$(newest)
    if [ "$(printf '%s\n' "$version" "$(pinned)" | sort -V | tail -n 1)" != "$(pinned)" ]; then
      echo "$version"
    fi
    ;;
  pin)
    version=${2:-$(newest)}
    [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "\"$version\" is not a version of Blood." >&2; exit 1; }
    sha256=$(gh api "$blood/releases/tags/v$version" --jq ".assets[] | select(.name == \"blood-$version-linux-x86_64.tar.gz\") | .digest | ltrimstr(\"sha256:\")")
    commit=$(gh api "$blood/commits/v$version" --jq .sha)
    [[ $sha256 =~ ^[0-9a-f]{64}$ && $commit =~ ^[0-9a-f]{40}$ ]] || { echo "Blood $version has no checksum or no commit." >&2; exit 1; }

    old=$(pinned)
    sed -i -E "s|^( *// sha256: ).*|\1$sha256|; s|^( *// commit: ).*|\1$commit|; s|^( *toolchain: ).*|\1\"$version\"|" workspace.blood
    sed -i "s/ ${old//./\\.} and Clang/ $version and Clang/" README.md docs/guide/install.md
    # What the install page says about an older version was tried with the pin before this one.
    sed -i '/^Hyper also compiles and runs on /,+1d' docs/guide/install.md
    echo "Blood $old -> $version"
    ;;
  lock)
    blood pkg lock
    blood pkg fetch
    node pkg/hyper/unaudited/take.ts
    ;;
  rewrite)
    old=${2:-$(git show HEAD:workspace.blood | pinned /dev/stdin)}
    if ! blood rewrite --help 2>&1 | grep -e '--to' > /dev/null; then
      echo "This Blood has no command rewrite with --to, so nothing is rewritten."
    # Blood refuses a changed checkout without the flag, and `pin` and `lock` changed it.
    # A refused rewrite writes nothing, and the code can still work. The checks decide that.
    elif ! blood rewrite --from "$old" --to "$(pinned)" --apply --allow-dirty; then
      echo "::warning::Blood refused to rewrite the code from $old to $(pinned)."
    fi
    ;;
  *)
    sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//;p}' "$0" >&2
    exit 2
    ;;
esac
