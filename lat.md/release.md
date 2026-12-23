# Release

Blood has no package registry, so a release is a Git tag and a GitHub release. The version is the one in [[pkg/hyper/package.blood]].

The script [[.depot/plan.sh]] picks the channel of a push to `master`. The push is `prod` when it changes that version, and [[.depot/workflows/release.yml]] then makes the tag `v<version>`. Every other push is `nightly`: it deploys the nightly site and tags nothing, because a project can depend on the branch `master` itself.

Only the user merges a pull request that changes the version.
