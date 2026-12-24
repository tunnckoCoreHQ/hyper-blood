#!/usr/bin/env bash
# Prints what a push to master ships, as the outputs of the job plan of
# release.yml. The argument is the commit before the push.
#
#   channel  `prod` when the push changes the version of pkg/hyper to one that has no tag yet,
#            else `nightly`
#   version  the version of pkg/hyper
set -euo pipefail

base=$1
git cat-file -e "$base^{commit}" 2> /dev/null || base=HEAD~1

version_at() {
  { git show "$1:pkg/hyper/package.blood" 2> /dev/null || true; } | sed -n 's/^ *version: "\(.*\)".*/\1/p' | head -n 1
}
version=$(version_at HEAD)
before=$(version_at "$base")

# Without tags every version looks new, and a push could ship prod by mistake.
if [ -z "$(git tag --list 'v[0-9]*')" ]; then
  echo "This checkout has no release tag. Fetch the tags first." >&2
  exit 1
fi

channel=nightly
if [ -n "$before" ] && [ "$version" != "$before" ] && ! git rev-parse -q --verify "refs/tags/v$version" > /dev/null; then
  channel=prod
fi
echo "channel=$channel"
echo "version=$version"
