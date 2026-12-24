# Development

The root `AGENTS.md` gives the checks and the rules of the repo. This page says how the documents are written, and how a change lands on `master`.

## Conventions

The pages of `lat.md/` follow the lat.md format, and `pnpm lat` in `site` runs `lat-core check` on them. It fails on a link whose target is gone and on a section with no short first paragraph.

- A page explains a reason, a boundary, or a limit that the code cannot show.
- Each section starts with a paragraph of at most 250 characters.
- A link to a page, a file, or a symbol is a wiki link, such as `[[overview#The parts]]`.
- A comment `// @lat: [[section]]` in the code links to the section that explains that code.
- A page of `docs/` starts with frontmatter that has a `description`, and then the title as a `#` heading. A `title` in the frontmatter too would show it two times. It names only what a user types or sees.

### The examples of the docs

[[tools/check-docs/check.mjs]] compiles each Blood block of the README and of `docs/guide`. A block that names something it does not write, such as `Db`, gets it from `tools/check-docs/names.blood`.

The blocks are in a project outside the workspace, with the `package.blood` that the install page shows and this checkout as a Git dependency. Blood checks the access and the namespace of a package only when it fetched it. So this check finds what `blood check` in the repo cannot: a missing entry in `caps`, a path between two packages, or a namespace of another package.

It only compiles the blocks, and runs none of them. The blocks in other languages are not checked here, and `examples/clients` runs the clients.

## The version of Blood

The file [[workspace.blood]] is the only place that decides the version. The flake and the setup action of CI read the version and the checksum from it, and the landing page reads the version.

The README and the install page name the version as text, and the check of the docs fails when one of them names another. The benchmarks keep the version that they were measured with.

### The move to a new release

The script [[tools/move-blood.sh]] makes a move, for a person and for CI. It writes the pin, then the lock of the packages, because the packages of Blood come from the tag of its release. Then `take.ts` of [[jose]] copies the RSA code again.

A person runs it in two steps, because the second one needs the new Blood:

```sh
tools/move-blood.sh pin
nix develop -c tools/move-blood.sh lock
```

It removes the sentence of the install page about an older version, because nobody tried that version with the new pin.

### The workflow that keeps up

[[.depot/workflows/blood.yml]] looks for a new release every 12 hours. A move that passes every check of `ci` merges by itself, and makes no release of hyper-blood.

The checks run code of the new release, so their job can only read. Another job opens the pull request from the branch `blood/update`. It makes the pin itself, and takes only `package.lock` and the copied RSA code from the checks. The next run writes that branch again, so nobody pushes to it.

That job then approves the pull request as `olstenlarck` with [[development#Merging#The approval of the release PR|the secret of the release PR]]. It does so only for the commit that it made, and only when no other file changed. Without the secret, the pull request waits with auto-merge on, and the run warns.

The job then waits for the merge, because nobody else looks at a pull request that a check or the queue refused.

A move that fails opens one issue with the failed step and its first errors. Every run updates it, and a run that passes closes it. The workflow writes nothing to the tracker of Blood, because it cannot tell a bug from a wanted change.

### Blood on NixOS

NixOS cannot run the released binary, and a patched one refuses the released standard library. So the flake patches the binary and lets it build that library from the source of the same release.

It takes about a minute for each version, and Nix keeps the result for every checkout. CI uses the released binary as it is.

## Workflows

Five workflows run on Depot CI. Each lists only its own jobs, and a check is named `<workflow> / <job>`.

| Workflow | On | Does |
| --- | --- | --- |
| [[.depot/workflows/ci.yml]] | A pull request and the queue | The checks |
| [[.depot/workflows/preview.yml]] | A pull request | Deploys the preview, updates it on each push, and deletes it on close |
| [[.depot/workflows/release.yml]] | A push to `master` | Ships the nightly or prod |
| [[.depot/workflows/blood.yml]] | Every 12 hours, and by hand | Moves the repo to a new release of Blood |
| [[.depot/workflows/hold.yml]] | A pull request and the queue | Holds a pull request with the label "do not merge" |

A new name of a workflow or a job changes the name of its check, and the branch rules require some of them by name. The required checks are:

- `ci / check`
- `ci / test`
- `hold / label`

The preview is never required.

### The notes of bandage

One more workflow only gives advice. [[.depot/workflows/bandage.yml]] notes on the lines of a pull request what the change made worse: dead code, an unused dependency, an import cycle, repeated code, or a function that became hard to follow.

It is not a required check, and a finding does not fail it. The tool, [bandage](https://github.com/anveld-dev/bandage), is new, so a false alarm must not block a merge.

[[tools/bandage.sh]] pins the commit, builds it once, and also runs it on a laptop. `bandage.toml` lists what it ignores, each with its reason. A new package that apps use joins `public_packages` there. Else every public item that nothing here calls gets a note.

It goes by names, so one live `parse` keeps every `parse` alive. `blood lint --dead` knows the types, but it lists each plugin that no example starts. So neither of them decides alone that something can go.

## Merging

The branch `master` has a merge queue, and the repo has auto-merge. A pull request enters the queue when it is approved and its required checks pass.

The queue runs `ci / check` and `ci / test` again on top of `master`, then lands the pull request. So it needs no rebase before it enters, and no check runs again on `master`: the queue tested the same commit.

The commit on `master` is the commit of the queue, so it lists the jobs of the queue next to the jobs of the release.

The required job of the workflow `hold` fails while the label "do not merge" is on. A label on a pull request that is already in the queue comes too late.

### The release PR runs no checks

The job `scope` of [[.depot/workflows/ci.yml]] finds the release PR, on the pull request and in the queue. The other jobs then skip, and GitHub counts a skipped required job as passed.

It is the one that the bot `depot-code-access[bot]` opened from the branch `release/master` of this repo. The job asks GitHub for the author, because the event of the queue has only the number of the pull request. A pull request of anybody else with the same title or branch name runs every job. The jobs also run when `scope` fails.

A new job of the checks copies the `needs` and the `if` of `check`, and its name joins the list `CHECKS` of [[.depot/workflows/preview.yml]]. A required job is not a matrix, because a skipped matrix does not report the names of its parts, and then the release PR waits forever.

### The approval of the release PR

The Depot CI secret `OLSTENLARCK_HQ_PAT` is a GitHub token of `olstenlarck`, the other account of the org. The release job approves the release PR with it, and the workflow `blood` its own pull request, because the branch rules want an approval.

Without the secret, both skip the approval with a warning. This command asks for the value. Only the branch `master` gets it:

```sh
depot ci secrets set OLSTENLARCK_HQ_PAT hyper-blood --repo tunnckoCoreHQ/hyper-blood --branch master
```

### The cache of the checks

A pull request and the queue read only the caches of their own branch and of `master`, and `master` runs no check.

A cold `blood test` takes seconds, so the jobs keep no cache.

### The Redis of the tests

The job `test` starts a Redis server and gives its address in `HYPER_REDIS_URL`. Blood cannot skip a native test, so without the address those tests print "skipped" and pass. In CI they fail instead.
