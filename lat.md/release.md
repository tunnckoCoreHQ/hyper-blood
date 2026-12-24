# Release

Blood has no package registry, so a release is a Git tag and a GitHub release. The version is the one in [[pkg/hyper/package.blood]].

The script [[.depot/plan.sh]] picks the channel of a push to `master`. The push is `prod` when it changes that version, and [[.depot/workflows/release.yml]] then makes the tag `v<version>`. Every other push is `nightly`: it deploys the nightly site and tags nothing, because a project can depend on the branch `master` itself.

The install page and the landing page install the tag of the version, so the pull request that changes the version changes `docs/guide` too. The check of the docs fails when a page names another tag.

The notes of a release start with what hyper-blood is and the warning about production. The list of the merged pull requests follows.

## The daily release

[[.depot/workflows/daily.yml]] releases `master` every day at 06:17 UTC, when it has commits since the last tag. That is a quiet hour, and it comes after the run that moves the repo to a new Blood. It also starts by hand:

```sh
depot ci dispatch --repo tunnckoCoreHQ/hyper-blood --workflow daily.yml --ref master
```

A `feat` or a breaking change since the tag raises the minor version, and anything else the patch.

The workflow opens the release PR from the branch `release/master`, approves it with the same step as [[development#The version of Blood#The workflow that keeps up|the move to a new Blood]], and waits for the merge and for the GitHub release. A release PR that is still open gets the new commit, so there is never a second one.

The label "do not merge" on the release PR holds the release, and the run then ends without a failure. Any other failure opens or updates one issue, and the next good run closes it.

A version that has no tag is a failure too: then [[.depot/workflows/release.yml]] stopped after the merge. Run it again before the next release.
