# Agents

This repo is part of the tunnckoCoreHQ T3 Code project, the `~/github/tunnckoCoreHQ` folder. Agents launch from that folder, which loads the org skills from the `skills` repo and the root `AGENTS.md`. This repo has no skills folder of its own.

Hyper for Blood - one API definition gives a server, OpenAPI, MCP tools, a CLI and typed clients

## Read first

- The page `lat.md/lat.md` lists the pages of the knowledge base. Read it, then the page that covers your change.
- The glossary `GLOSSARY.md` owns the terms. Use them as written. It is a link to `docs/reference/glossary.md`.
- The folder `lat.md/adr/` holds the decisions. Read the ADR before you change what it decided.

## Checks

Run all of these before you report a change as done. CI runs the same commands.

```sh
nix develop            # Blood and Clang, in any shell without them
blood pkg fetch        # once in a new checkout
blood check
blood lint
blood test
node tools/check-docs/check.mjs   # compiles the examples of the docs, and runs the install commands
bash bench/memory/check.sh        # a change to code that handles a key
```

After a change to Blood code, `nix develop -c bash tools/bandage.sh audit` lists the dead code, the unused dependencies and the repeated code that the branch added. It is advice, not a check.

A change to `lat.md`, `docs`, or `site` also runs these commands in the folder `site`:

```sh
pnpm install
pnpm lat
pnpm validate
pnpm build
```

## Rules of this repo

- The folder `docs` holds the documents for users and their agents, and the site publishes it. A change to what a user types or sees updates them in the same commit.
- The folder `lat.md` is the knowledge base of this repo, in the format of lat.md. A change to the behavior, the architecture, or a decision updates it in the same commit.
- A page in `lat.md` or `docs` carries no date and no change log. The Git history is the log.
- Read `blood guide` and the skill of the Blood repo before you write Blood. Blood is pre-alpha: look up a signature with `blood map --sig`, do not recall it.
- A runtime trap in a handler ends the whole server. Request data goes through checked operations: `checked_add`, `get_view`, `??` and `fail`, never `+` or `[i]` on a number that a caller sent.
- The files in `pkg/hyper` at the top level are the core, and every output reads `hyper.Spec` from it. A plugin or an output is a folder of its own with the namespace `hyper.<name>`, and it does not change the core.
- `check` and `test` share the store of the checkout, and the later one can cancel the earlier one. To run them at the same time, give one of them its own: `blood --slot check check`.
- Before you remove a worktree, run `bash tools/free-store.sh` in it, because its stores are in `~/.cache` and stay. Never delete another part of `~/.cache`.
- Never print, log, or save a secret or the environment. No `env`, `printenv`, `export`, `declare -x`, `set`, or `nix print-dev-env` into the terminal, a file, a prompt, or a message, and never open a file that may hold their output. The shell of this machine holds live secrets.
- A command that needs a secret reads it itself, from the variable or the file, or gets it through a pipe, such as `printf %s "$TOKEN" | tool --from-stdin`. It never goes in an argument, because other programs can see those.
- To use Blood, prefix the command (`nix develop -c <command>`), or set only `PATH` and `BLOOD_CC`.
- Never create a branch by hand. Work on the branch that T3 Code made for your thread. When you need another one, its name starts with `t3code/`.
- Never approve, merge, or push to the release pull request from `release/master`, because its merge ships prod. The workflow `auto-release` makes it, approves it, and merges it.
- The release is automatic every 12 hours. Never start `auto-release` in between unless the user asks. A pull request that must wait for others keeps the label `do not merge`, so half a change never lands on `master`.
