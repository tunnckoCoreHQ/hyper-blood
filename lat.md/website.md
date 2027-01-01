# The site

The site at https://hyper-blood.wgw.lol has a landing page and the docs. Blume builds it from the folder `docs`, and Cloudflare serves the files as static assets. The site has no Worker code.

The project is the folder `site`, with its own `package.json` and lockfile.

- The landing page at `/` is [[site/pages/index.astro]]. It shows the definition of `examples/shelf/main.blood` and the numbers of `docs/guide/benchmarks.md` from those files, and the commands of the install page. The outputs next to the definition are copies of what the built example printed, so a change to an output needs a new copy. The build fails when a marked phrase is gone from the definition.
- The page `docs/guide/install.md` is `/docs/guide/install`. The sidebar follows the folders.
- The files in `site/public/new` are a new app, and the install page fetches them from `/new/`. [[release#The files for a new app]] says which version they name.
- The logo and the favicon are `site/public/icon.svg`.
- The colors are those of blood-lang.org. The accent, the fill and the background are in [[site/blume.config.ts]], and the other ones in `site/theme.css`. An error is amber, because the accent is red.
- Blume also writes a Markdown copy of each page and an `llms.txt` for agents. The text of `agents.llmsTxt.details` in [[site/blume.config.ts]] opens it, and says when to use hyper-blood.

`pnpm build` writes the site to `site/dist`. The command `cf build` packs it for Cloudflare, and [[site/vite.config.ts]] hands it that folder. The file [[site/cloudflare.config.ts]] is the only config of the Worker.

## Deploys

The domain itself changes only with a release. A merge to `master` goes to `nightly.hyper-blood.wgw.lol`, and a pull request that changes what the site shows gets a preview of its own. Only the release PR gets none.

| Event | What runs |
| --- | --- |
| A pull request that changes what the site shows opens or gets a push, except the release PR | [[.depot/workflows/preview.yml]] waits for the checks, deploys `pr-<number>.hyper-blood.wgw.lol`, and writes the address in one comment. |
| Any other pull request than the release PR closes or merges | The same job deletes the preview and marks the comment. Without a preview it does nothing. |
| A normal merge to `master` | The job `nightly site` of [[.depot/workflows/release.yml]] deploys the preview `nightly`, which nothing deletes. |
| The merge of the release PR | The job `prod site` of the same workflow puts the new version on `hyper-blood.wgw.lol`. |

The job of the preview waits in its first step, because `needs` cannot name a job of another workflow. It is not a job of `ci`, because a skipped job shows on every other pull request.

The [[release#The automatic release#The release PR|release PR]] changes only the version, so nobody looks at a preview of it. The job is skipped for it, also on the close, and a skipped check is not a failed one. The condition asks for the bot as the author, this repo, and the branch `release/master`, because anybody can give a branch that name.

The delete runs on every other close. The path filter looks at the final diff of the pull request, which can lose the change to the site that made the preview.

The delete checks out the default branch, because the branch of a closed pull request can be gone. A push and a close stop the run before them, so an older run cannot deploy the preview again after the delete.

The step that deploys or deletes is the only one with the secrets in its `env`. So the action `build-site` builds everything first, and the deploy uploads that output with `--prebuilt`. It builds a preview and the nightly with `CLOUDFLARE_PREVIEW_BUILD=true`, because `cf previews deploy` refuses a production build.

### version.json

Every deploy serves the static file `/version.json`, which names the commit that it shows. The script [[.depot/version.sh]] writes it after the build, with the header `Cache-Control: no-store`.

| Field | Value |
| --- | --- |
| `commit` | The full SHA. In a preview it is the head of the pull request, not the merge commit that CI checks out. |
| `source` | The tree of that commit on GitHub. |
| `channel` | `preview`, `nightly`, or `prod`. |
| `version` | The version that the push publishes. It is `null` in a preview, and on a nightly that publishes none. |
| `pr` | The number of the pull request in a preview, else `null`. |
| `built_at` | The time of the build, in UTC. |

After each deploy, the job reads the file from the public address for up to a minute. It fails when the file does not name the commit that it deployed. A local `pnpm build` writes no such file.

### Turn the deploys on

A new repo deploys no site until it has two Depot CI secrets. Until then the jobs build the site and skip the deploy with a warning.

1. Deploy once from the folder `site` with a login that can create a Worker: `pnpm exec cf login`, then `pnpm build` and `pnpm exec cf deploy`. A token for one Worker needs that Worker to exist.
2. Make an account-owned API token with two permissions: `Individual Workers Editor` on the Worker `hyper-blood-site`, and `Workers Routes Write` on the zone `wgw.lol`.
3. Add the secrets. Each command asks for the value. `CLOUDFLARE_API_TOKEN` comes last, because it turns the deploys on. It has two variants with the same value: one for `master`, and one for the workflow `preview.yml`. No other workflow gets it.

```sh
depot ci secrets set CLOUDFLARE_ACCOUNT_ID hyper-blood --repo tunnckoCoreHQ/hyper-blood
depot ci secrets set CLOUDFLARE_API_TOKEN hyper-blood --repo tunnckoCoreHQ/hyper-blood --branch master
depot ci secrets set CLOUDFLARE_API_TOKEN hyper-blood-preview --repo tunnckoCoreHQ/hyper-blood --workflow preview.yml
```
