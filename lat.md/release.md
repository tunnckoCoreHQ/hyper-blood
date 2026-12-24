# Release

Blood has no package registry, so a release is a Git tag and a GitHub release. The version is the one in [[pkg/hyper/package.blood]].

The script [[.depot/plan.sh]] picks the channel of a push to `master`. The push is `prod` when it changes that version to one that has no tag yet, and [[.depot/workflows/release.yml]] then makes the tag `v<version>`. Every other push is `nightly`: it deploys the nightly site and tags nothing, because a project can depend on the branch `master` itself.

So a version can go back to the last release without a deploy to prod, for example when a release was taken back. The script stops when the checkout has no release tag at all, because every version would then look new.

The install page and the landing page install the tag of the version, so the pull request that changes the version changes `docs/guide` too. The check of the docs fails when a page names another tag.

The notes of a release start with what hyper-blood is and the warning about production. The list of the merged pull requests follows.

## The release of a wave

A release happens once, at the end of a wave of changes. A person decides when that is and starts [[.depot/workflows/daily.yml]]. It has no schedule, because a clock does not know when a wave is done.

It releases `master` when that has commits since the last tag:

```sh
depot ci dispatch --repo tunnckoCoreHQ/hyper-blood --workflow daily.yml --ref master
```

A `feat` or a breaking change since the tag raises the minor version, and anything else the patch.

The workflow opens the release PR from the branch `release/master`, approves it with the same step as [[development#The version of Blood#The workflow that keeps up|the move to a new Blood]], and waits for the merge and for the GitHub release. A release PR that is still open gets the new commit, so there is never a second one.

The label "do not merge" on the release PR holds the release, and the run then ends without a failure. Any other failure opens or updates one issue, and the next good run closes it.

A version that has no tag is a failure too: then [[.depot/workflows/release.yml]] stopped after the merge. Run it again before the next release.
