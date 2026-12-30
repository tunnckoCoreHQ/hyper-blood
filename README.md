# hyper-blood [![license](https://badgen.net/github/license/tunnckoCoreHQ/hyper-blood)](LICENSE)

[![depot ci](https://badgen.net/github/checks/tunnckoCoreHQ/hyper-blood/master?label=depot%20ci&icon=https://depot.dev/favicon-dark/favicon.svg)](https://github.com/tunnckoCoreHQ/hyper-blood/commits/master)
[![BloodPkg](https://bloodpkg.org/badge/tunnckocorehq/hyper-blood.svg)](https://bloodpkg.org/pkg/tunnckocorehq/hyper-blood/)

**A web framework for [Blood](https://blood-lang.org).** Write your API once. Get the rest: the server, OpenAPI, MCP tools, a CLI and typed clients. It follows [Hyper](https://hyperjs.ai) for Bun.

**Thank you, [Depot CI](https://depot.dev/products/ci), for powering our builds and publishing.**

[Site](https://hyper-blood.wgw.lol) - [Docs](https://hyper-blood.wgw.lol/docs) - [Glossary](docs/reference/glossary.md) - [Knowledge base](lat.md/lat.md)

> [!WARNING]
> **Do not use this in production.** Blood is a pre-alpha language. HMAC, Ed25519 and TLS [can run on AWS-LC](docs/guide/cryptography.md), but RSA and ECDSA tokens, and the code of Blood around that library, are unaudited. The sign-in parts of this library build on them. A runtime trap in a handler ends its process and every request that is open there. `serve` and `hyper.supervise` then [start the server again](docs/guide/server.md#when-an-operation-traps).

```rust
/// A book on the shelf.
@derive(hyper.Schema)
pub struct Book { pub id: u64, pub title: str }

@derive(hyper.Schema)
pub struct NewBook {
    /// The title on the cover.
    @hyper.Schema(min_len: 1, max_len: 200) pub title: str,
}

@derive(hyper.Api)
@hyper.api(title: "Books", version: "1.0.0")
pub shareable service Books {
    /// Adds a book.
    @hyper.post(path: "/books", status: 201, tool: true)
    fn add(book: NewBook) -> Book
}

pub layer BooksLive: Books {
    fn add(book: NewBook) -> Book { Book { id: 1, title: book.title.clone() } }
}

pub fn main() -> u8 needs { std.sys.Host } {
    provide { hyper_awslc.Live, BooksLive, Books.App, hyper.openapi.Serve(hyper.openapi.Options {}) } { hyper.cli.run("shelf") }
}
```
This one definition gives all of these, and none of them needs more code:

| Command | What you get |
| --- | --- |
| `shelf serve` | The server. It checks the input, and it has `/openapi.json` and a page at `/docs` |
| `shelf books add --title Dune` | A CLI for the API |
| `shelf mcp` | The operations with `tool: true` as MCP tools, over standard input and output |
| `shelf client typescript` | A typed client, in one of 15 languages |
| `shelf openapi` | The OpenAPI 3.1 document |
| `shelf routes`, `shelf security` | Every operation with its access, and a check for unsafe settings |

## Install

You need Blood 0.0.28 and Clang 16 or newer. It is tested on Linux only. On NixOS, `nix develop github:tunnckoCoreHQ/hyper-blood` has both.

1. Make a project with `blood new shelf`.
2. Copy the `package.blood` from the page [Install](docs/guide/install.md). It pins a release, and it names each access that the library gets, because Blood gives a package from outside nothing by default.
3. Run `blood pkg lock`.
4. Put the example above into `main.blood`, below the line `namespace shelf`.
5. Run `blood run shelf.main -- serve`.

[`examples/shelf`](examples/shelf/main.blood) is a larger version with tests. On a laptop with 12 threads, its first build took 13 seconds with `--dev`, and a build after one change took 2 seconds. The release binary has 7.3 MB, of which 2.8 MB are AWS-LC, and uses 6.5 MB of memory while it serves. [`examples/shelf_file`](examples/shelf_file/main.blood) keeps the books in a file. In [`examples/shelf_mcp`](examples/shelf_mcp/README.md) an AI agent changes a draft of the shelf over MCP, and a person merges it.

## What is there

| Part | What it has |
| --- | --- |
| [Server](docs/guide/server.md) | HTTP and HTTPS, limits, a clean stop, safe headers, [AWS-LC for the cryptography](docs/guide/cryptography.md), [a typed configuration](docs/guide/config.md) |
| [Schemas](docs/guide/api.md) | Checks on every input, with all problems in one answer |
| [Live answers](docs/guide/live.md) | Server-sent events, streams and [WebSockets](docs/guide/sockets.md) |
| Outputs | [OpenAPI and JSON Schema](docs/guide/openapi.md), [MCP](docs/guide/mcp.md), [clients](docs/guide/clients.md), [a CLI](docs/guide/cli.md), [llms.txt](docs/guide/llms.md) |
| Sign-in | [Sessions](docs/guide/sessions.md), [Google, GitHub and other providers](docs/guide/oauth-sign-in.md), [JWT](docs/guide/jwt.md), [API keys and passwords](docs/guide/sign-in.md), [webhooks](docs/guide/webhooks.md), [an OAuth provider of your own](docs/guide/oauth-provider.md) |
| State | [A store](docs/guide/store.md) in memory, SQLite or Redis, for [rate limits](docs/guide/rate-limit.md), [idempotency](docs/guide/idempotency.md), [a cache](docs/guide/cache.md), [a circuit breaker](docs/guide/circuit.md) and [cron jobs](docs/guide/cron.md) |
| [HTTP plugins](docs/guide/http-plugins.md) | CORS, CSP, ETag, compression, static files, a proxy, health probes, logs, traces and metrics |
| [Tests](docs/guide/testing.md) | Requests in memory, a check against the spec, and a fuzzer for every operation |

[Coming from Hyper](docs/guide/from-hyper.md) names the package here for each one there, and what has no counterpart.

## Credit

[Hyper](https://github.com/pontusab/hyper) by Pontus Abrahamsson and Midday Labs is the framework that this one follows: its features, its safe defaults and the behavior in its tests. This is an independent rebuild for another language, and it shares no code with it.

## License

MIT. See [LICENSE](LICENSE), and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for Hyper and Blood.
