# Release

Blood has no package registry, so a release is a Git tag and a GitHub release. The version is the one in [[pkg/hyper/package.blood]].

The script [[.depot/plan.sh]] picks the channel of a push to `master`. The push is `prod` when it changes that version to one that has no tag yet, and [[.depot/workflows/release.yml]] then makes the tag `v<version>`. Every other push is `nightly`: it deploys the nightly site and tags nothing, because a project can depend on the branch `master` itself.

So a version can go back to the last release without a deploy to prod, for example when a release was taken back. The script stops when the checkout has no release tag at all, because every version would then look new.

The install page and the landing page install the tag of the version, so the pull request that changes the version changes `docs/guide` too. The check of the docs fails when a page names another tag.

The notes of a release start with what hyper-blood is and one line that it is pre-alpha. The list of the merged pull requests follows.

## The order of a release

The tag comes before the site, because the pages of the site install the tag. So prod never names a tag that does not exist, and the nightly site names the last one until the release PR merges.

Only the README on GitHub changes with the merge itself. It names the new tag for the minutes that [[.depot/workflows/release.yml]] needs to build the example and make the tag.

The install page also names the noble-blood that the release was built with. `master` can move to a newer one, and Blood refuses two commits of one repo, so only the script [[.depot/auto-release.sh]] writes that tag into the page.

## The automatic release

[[.depot/workflows/auto-release.yml]] releases `master` every 12 hours, at 03:00 and 15:00 in Sofia. That is one hour after each run of [[.depot/workflows/blood.yml]], so a move to a new Blood is normally merged by then, and there is time for a fix when it fails.

Depot CI reads a schedule in UTC and ignores a time zone. The times are the ones of the winter, and in summer both workflows start one hour later.

Nobody forces a release in between unless the user asks for one. Then this command starts it:

```sh
depot ci dispatch --repo tunnckoCoreHQ/hyper-blood --workflow auto-release.yml --ref master
```

Any run can release what is on `master`. So a pull request that must wait for others keeps the label "do not merge", and half a change never lands there.

### Hold the release

An open issue with the label "hold release" holds every automatic release, for a series of pull requests that belong together, or until a person has looked at the release.

The run still opens or updates the release PR, so everybody sees what waits. The PR gets the label "do not merge" and names the issue. The run does not approve it, turns auto-merge off, and ends green. After somebody closes the issue, the next run takes the label away and releases.

The hold is an issue and not a setting, because its text says who waits for what, and everybody sees it in the list. A run that cannot read the issues fails, so it never misses a hold. An issue that somebody opens while a run already waits for its merge comes too late: that PR needs the label "do not merge" by hand.

### What makes a release

A run releases only when a commit since the last tag changed something that a user gets. Else it ends green, and its log says why.

- These paths count: `pkg`, `examples`, `docs`, `site`, and `README.md`. The version of Blood in `workspace.blood` counts too.
- Tests do not count, also inside those folders: the files `*_tests.blood` and the folders `testdata`.
- Nothing else counts, such as CI, `lat.md`, `bench`, and `tools`.

Only the commits that count decide the version. A `feat` or a breaking change raises the minor version, and anything else the patch.

### The release PR

The workflow opens the release PR from the branch `release/master`, and approves it with the same step as [[development#The version of Blood#The workflow that keeps up|the move to a new Blood]]. A release PR that is still open gets the new commit, so there is never a second one. It gets [[website#Deploys|no preview of the site]].

It waits for the merge, the GitHub release, and the site of the new version.

The label "do not merge" on the release PR holds the release, and the run then ends without a failure. A run takes away only the label that the workflow put there, so the one of a person holds until that person removes it. Any other failure opens or updates one issue, and the next good run closes it.

A version that has no tag is a failure too: then [[.depot/workflows/release.yml]] stopped after the merge. Run it again before the next release. When only the site failed, the tag exists, and a new run would ship the nightly. Then run only the failed job again.
