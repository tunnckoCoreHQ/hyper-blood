#!/usr/bin/env bash
# Moves the repo to another release of Blood, and to the noble-blood that is made for it. The workflow blood.yml runs it,
# and a person can:
#
#   tools/move-blood.sh next              prints the newest release, or nothing when the repo has it
#   tools/move-blood.sh noble [version]   prints the noble-blood for that version of Blood (the pinned one without
#                                         an argument), as `tag v1.2.3` or `rev <commit>`: its newest release, else
#                                         its branch master. It prints nothing when neither names that version, and
#                                         when the repo has it
#   tools/move-blood.sh pin [version] [noble]
#                                         writes the version, the checksum, and the commit of a release
#                                         (the newest one without an argument) into workspace.blood, and
#                                         the version into the README and the install page. It writes what
#                                         `noble` prints, or the second argument, into every package that
#                                         uses noble-blood
#   nix develop -c tools/move-blood.sh lock
#                                         writes package.lock again, and fails when noble-blood and Blood
#                                         link two versions of AWS-LC. It needs the Blood that `pin` named,
#                                         so it is a step of its own.
#   nix develop -c tools/move-blood.sh rewrite [version]
#                                         runs `blood rewrite` for every release after that version, which
#                                         is the one of the last commit without an argument. It renames what
#                                         Blood renamed. Run it after `lock`.
#
# `next`, `noble` and `pin` need `gh`, and run nothing from the release.
set -euo pipefail
cd "$(dirname "$0")/.."

blood=repos/anomalyco/blood
pinned() { sed -n 's/^ *toolchain: "\(.*\)".*/\1/p' "${1:-workspace.blood}"; }

noble=repos/tunnckoCoreHQ/noble-blood
# All of them name the same noble-blood, because Blood refuses two commits of one repo.
noble_manifests=(pkg/hyper/package.blood pkg/hyper_awslc/package.blood)
pinned_noble() { sed -n 's/.*noble-blood\.git", \(tag\|rev\): "\([^"]*\)".*/\1 \2/p' "${noble_manifests[@]}" | sort -u; }

# A package of an older Blood can fail to build, so noble-blood has to name the same version. It moves to a new Blood an
# hour before its release, so its branch counts too. Its commits stay, because its branch gets no force-push.
noble_for() {
  local version=$1 kind ref names
  for kind in tag rev; do
    if [ "$kind" = tag ]; then ref=$(gh api "$noble/releases/latest" --jq .tag_name); else ref=$(gh api "$noble/commits/master" --jq .sha); fi
    names=$(gh api "$noble/contents/workspace.blood?ref=$ref" -H "Accept: application/vnd.github.raw" | pinned /dev/stdin)
    if [ "$names" = "$version" ]; then
      if [ "$kind $ref" != "$(pinned_noble)" ]; then echo "$kind $ref"; fi
      return
    fi
  done
  echo "No noble-blood names Blood $version yet." >&2
}

# A program links the AWS-LC of both, under the same names. With two versions, the code of one would call the other.
archives() { sed -n '/^ *archives: \[/,/^ *\]$/p' "$(blood pkg info "$1" | sed -n 's/^ *cached: //p')/package.blood"; }
same_awslc() {
  [ "$(archives tls.awslc | grep -c 'sha256: "[0-9a-f]\{64\}"')" -gt 0 ] || { echo "tls.awslc of Blood names no archives." >&2; exit 1; }
  if ! diff <(archives tls.awslc) <(archives noble_blood.awslc); then
    echo "noble-blood links another AWS-LC than Blood $(pinned), so it has to move first." >&2
    exit 1
  fi
}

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
  noble)
    noble_for "${2:-$(pinned)}"
    ;;
  pin)
    version=${2:-$(newest)}
    made_for=${3-$(noble_for "$version")}
    [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "\"$version\" is not a version of Blood." >&2; exit 1; }
    sha256=$(gh api "$blood/releases/tags/v$version" --jq ".assets[] | select(.name == \"blood-$version-linux-x86_64.tar.gz\") | .digest | ltrimstr(\"sha256:\")")
    commit=$(gh api "$blood/commits/v$version" --jq .sha)
    [[ $sha256 =~ ^[0-9a-f]{64}$ && $commit =~ ^[0-9a-f]{40}$ ]] || { echo "Blood $version has no checksum or no commit." >&2; exit 1; }

    [[ $made_for =~ ^(|tag\ v[0-9]+\.[0-9]+\.[0-9]+|rev\ [0-9a-f]{40})$ ]] || { echo "\"$made_for\" is no tag and no commit of noble-blood." >&2; exit 1; }

    old=$(pinned)
    sed -i -E "s|^( *// sha256: ).*|\1$sha256|; s|^( *// commit: ).*|\1$commit|; s|^( *toolchain: ).*|\1\"$version\"|" workspace.blood
    sed -i "s/ ${old//./\\.} and Clang/ $version and Clang/" README.md docs/guide/install.md
    # What the install page says about an older version was tried with the pin before this one.
    sed -i '/^Hyper also compiles and runs on /,+1d' docs/guide/install.md
    if [ -n "$made_for" ]; then
      sed -i -E "s#(noble-blood\.git\", )(tag|rev): \"[^\"]*\"#\1${made_for% *}: \"${made_for#* }\"#" "${noble_manifests[@]}"
    fi
    echo "Blood $old -> $version, noble-blood ${made_for:-stays}"
    ;;
  lock)
    blood pkg lock
    blood pkg fetch
    same_awslc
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
