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

The blocks are in a project outside the workspace, which the commands of the install page made, with this checkout as a Git dependency. Blood checks the access and the namespace of a package only when it fetched it. So this check finds what `blood check` in the repo cannot: a missing entry in `caps`, a path between two packages, or a namespace of another package.

The check changes no line of a block. Blood checks every `main` as the root of a program, so a rewritten `main` can fail where the one of the page works.

It compiles the blocks, and runs none of them. The blocks in other languages are not checked here, and `examples/clients` runs the clients.

### The commands of the install page

The same script runs the commands of [[docs/guide/install.md]], as the page has them, until the first app answers. Then it adds every package beside `hyper`. Only the addresses are others: this checkout, its noble-blood, and a free port.

- **The copies.** The README has the same commands, and the page shows the `package.blood` that they write. The check fails when one of them differs. The example of the README compiles in the same app.
- **Every other command.** A `blood pkg add` on any page of the guide runs too, also one inside a sentence.

One command for all of it is not possible. `blood pkg add` takes one package, and refuses it while a package that it brings along has rights that nobody approved. A right that the app gives to `hyper` does not count for Blood's `http`, and `http` brings `schedule`, `tls` and `tls.io`. So each of them has a command, in an order where every one finds its packages approved.

A package at the root of the repo would not save `--path pkg/hyper`. Blood takes the name of the package from the repo, and `hyper-blood` is no valid name. It also refuses the link `CLAUDE.md` at the root.

## The version of Blood

The file [[workspace.blood]] is the only place that decides the version. The flake and the setup action of CI read the version and the checksum from it, and the landing page reads the version.

The README and the install page name the version as text, and the check of the docs fails when one of them names another. The benchmarks keep the version that they were measured with.

### The move to a new release

The script [[tools/move-blood.sh]] makes a move, for a person and for CI. It writes the pin of Blood and [[development#The version of Blood#noble-blood moves too|the one of noble-blood]], then the lock of the packages, because the packages of Blood come from the tag of its release.

Last, `blood rewrite` renames in our code what the releases since the last pin renamed. One run covers every release between, so a skipped one needs no move of its own. It changes only Blood code: no manifest and no block of the docs.

Many changes of Blood have no rule that writes them, only a note. The rewrite then leaves a line that does not compile, and a person finishes it.

A person runs it in steps, because all but the first need the new Blood:

```sh
tools/move-blood.sh pin
nix develop -c tools/move-blood.sh lock
nix develop -c tools/move-blood.sh rewrite
```

It removes the sentence of the install page about an older version, because nobody tried that version with the new pin.

### The workflow that keeps up

[[.depot/workflows/blood.yml]] looks for a new release every 12 hours, at 02:00 and 14:00 in Sofia, and one hour later in summer. A move that passes every check of `ci` merges by itself, and makes no release of hyper-blood.

The checks run code of the new release, so their job can only read. Another job opens the pull request from the branch `blood/update`. It makes the pins itself, and takes only `package.lock` and [[development#The version of Blood#What the workflow accepts from a rewrite|the rewrite]] from the checks. The next run writes that branch again, so nobody pushes to it.

That job then approves the pull request as `olstenlarck` with [[development#Merging#The approval of the release PR|the secret of the release PR]]. It does so only for the commit that it made, and only when no other file changed. Without the secret, the pull request waits with auto-merge on, and the run warns.

The job then waits for the merge, because nobody else looks at a pull request that a check or the queue refused.

A move that fails opens one issue with the failed step and its first errors. Every run updates it, and a run that passes closes it. The workflow writes nothing to the tracker of Blood, because it cannot tell a bug from a wanted change.

### noble-blood moves too

`hyper` and `hyper_awslc` use [[0008-noble-blood-has-the-cryptography|noble-blood]] from Git, and a package of an older Blood can fail to build on a newer one. So each move takes the noble-blood whose `workspace.blood` names the same version.

noble-blood looks for a new Blood at the same minute as this repo, merges its move after about ten minutes, and releases an hour later. The release is too late for us, because our own release starts at that hour too.

- **The job `find` picks it** and hands it on, so the checks and the pull request have the same one. It takes the newest release when that names the version, and else the newest commit of `master`. `package.blood` then has a `rev` in place of a `tag`. noble-blood never rewrites its branch, so the commit stays.
- **It waits for the merge there,** up to 25 minutes.
- **After that it goes on with the old one,** and every check decides. A release of Blood breaks few packages, so that often works. When the old noble-blood does not build, nothing does, because the core uses it. The repo then stays on the old Blood, the issue says that noble-blood was late, and the next run tries again.
- **With another AWS-LC in Blood, the old one never passes.** Both packages link that library, and two versions in one program call each other. So [[tools/move-blood.sh]] compares the archives after it wrote the lock, and stops. noble-blood does not move by itself either then, so a person has to start there.
- **Without a new Blood,** a release of noble-blood with other code makes a move too. The release that follows a move to a commit has the same code, so it makes none.

### What the workflow accepts from a rewrite

The new release makes the rewrite, so the job with the secrets cannot make it again without running that release. It takes the diff as data and judges it with Git, in `take_rewrite` of [[.depot/blood.sh]].

- **Only Blood code that exists.** Each file is a `.blood` file under `pkg/`, `examples/` or `bench/` that was there before and keeps its mode. So a rewrite cannot touch `.depot/`, `tools/` or `flake.nix`, which run where the secrets are or on a laptop. The docs are not on the list, because a rewrite never changes them.
- **No manifest.** The job writes the pins in the `package.blood` of `hyper` and `hyper_awslc` itself. Every other change to a `package.blood` or `workspace.blood` is refused as a whole, not only a new entry in `caps` or `grants`. Blood does not rewrite manifests, and a rule for each field would miss the next field that gives a right.
- **At most 64 KB of diff.** A larger one is no small rename, and nobody would notice other code in it.

Anything else fails the job, and the issue names the files. So a move that needs a new right goes to a person.

This limits what a bad release can write, and does not prove that the code is right. The compiler of that release builds every app anyway. The rights of a package still bound its code, and the pull request runs every check again.

### The disk of a checkout

Blood keeps the packages and the build store of every checkout in `~/.cache/blood/v1`, and nothing in the repo. The store of a worktree is about 700 MB, and `git worktree remove` does not delete it.

So run [[tools/free-store.sh]] in a worktree before you remove it. For a worktree that is already gone, run it in another checkout with the absolute path of the old one:

```sh
bash tools/free-store.sh
bash tools/free-store.sh /path/of/the/old/worktree
```

It deletes the stores that name this path in their file `origin`, also those of `--slot`, and the project of [[development#Conventions#The examples of the docs|the check of the docs]]. The packages and the objects belong to every checkout, so it leaves them. `blood cache prune` limits the objects, and it does not free the store of a removed worktree.

Two checkouts never share a store, so they can run at the same time. In one checkout, `check` and `test` share one, and a cold run of both ends one of them with "source was superseded by a newer owner". `blood --slot check check` has a store of its own.

### Blood on NixOS

NixOS cannot run the released binary, and a patched one refuses the released standard library. So the flake patches the binary and lets it build that library from the source of the same release.

It takes about a minute for each version, and Nix keeps the result for every checkout. CI uses the released binary as it is.

Blood lets the C code of a package include only headers of the package, of the system, and of the folders beside the compiler. Nix has them in three other places, so the flake wraps Clang with links to them. Without that, `hyper_awslc` does not build.

## Workflows

Six workflows run on Depot CI. Each lists only its own jobs, and a check is named `<workflow> / <job>`.

| Workflow | On | Does |
| --- | --- | --- |
| [[.depot/workflows/ci.yml]] | A pull request and the queue | The checks |
| [[.depot/workflows/preview.yml]] | A pull request | Deploys the preview, updates it on each push, and deletes it on close. Skips the release PR |
| [[.depot/workflows/release.yml]] | A push to `master` | Ships the nightly or prod |
| [[.depot/workflows/auto-release.yml]] | Every 12 hours, and by hand | Releases `master` when a user gets something new |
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

[[tools/bandage.sh]] pins the commit, builds it once with the Blood of this repo, and also runs it on a laptop. `bandage.toml` lists what it ignores, each with its reason. A new package that apps use joins `public_packages` there. Else every public item that nothing here calls gets a note.

The whole repo has no warning, so each one is new. A function over the complexity limit is split where it does two things. One that is better whole keeps its reason beside it, in a comment `bandage-ignore-next-line`.

It goes by names, so one live `parse` keeps every `parse` alive. `blood lint --dead` knows the types, but it lists each plugin that no example starts. So neither of them decides alone that something can go.

## Merging

The branch `master` has a merge queue, and the repo has auto-merge. A pull request enters the queue when it is approved and its required checks pass.

The queue runs `ci / check` and `ci / test` again on top of `master`, then lands the pull request. So it needs no rebase before it enters, and no check runs again on `master`: the queue tested the same commit.

The commit on `master` is the commit of the queue, so it lists the jobs of the queue next to the jobs of the release.

The required job of the workflow `hold` fails while the label "do not merge" is on. A label on a pull request that is already in the queue comes too late.

### The jobs of the checks

The name of a new job of the checks joins the list `CHECKS` of [[.depot/workflows/preview.yml]]. A required job is not a matrix, because a skipped matrix does not report the names of its parts.

The release PR runs every check like any other pull request, because nobody reads it before it merges.

### The approval of the release PR

The Depot CI secret `OLSTENLARCK_HQ_PAT` is a GitHub token of `olstenlarck`, the other account of the org. The workflow `auto-release` approves the release PR with it, and `blood` its own pull request, because the branch rules want an approval.

Without the secret, both skip the approval with a warning. Only the branch `master` gets it.

### The cache of the checks

A pull request and the queue read only the caches of their own branch and of `master`, and `master` runs no check.

A cold run of each job takes about a minute, so the jobs keep no cache of Blood.

### The Redis of the tests

The job `test` starts a Redis server and gives its address in `HYPER_REDIS_URL`. Blood cannot skip a native test, so without the address those tests print "skipped" and pass. In CI they fail instead.
