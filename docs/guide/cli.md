---
description: One entry for your app, and a CLI for your API from the same definition
---

# Command line

An app needs one line in `main` to get its commands:

```rust
pub fn main() -> u8 needs { std.sys.Host } {
    provide { hyper_awslc.Live, BooksInMemory, Books.App } { hyper.cli.run("shelf") }
}
```

The commands of an API can call a server over HTTPS, so the program needs [a layer for TLS](cryptography.md). An app that speaks plain HTTP only can take `tls.Disabled` in place of `hyper_awslc.Live`, and then needs no [AWS-LC](install.md#aws-lc).

| Command | What it does |
| --- | --- |
| `shelf serve` | Serves the app on `127.0.0.1`. The port comes from `--port`, then `PORT`, then the second argument of `run`, which is 8080. The server runs in a [child process](server.md#when-an-operation-traps) that starts again after a trap. `--children 0` turns that off. |
| `shelf mcp` | Serves the [MCP tools](mcp.md) over the standard input and output. `--token` or `SHELF_TOKEN`, and `--header`, go with each call. `--dev` adds [three tools for the developer](mcp.md#tools-for-the-developer) of the app. |
| `shelf routes` | Lists every operation with its access. `--json` prints JSON. |
| `shelf openapi` | Prints the [OpenAPI document](openapi.md). `--server URL` names a server in it. |
| `shelf client typescript` | Writes a [typed client](clients.md) to the folder `--out`, and prints its path. |
| `shelf security` | Checks the app for unsafe settings. `--check` exits with 1 when a check fails, for CI. |
| `shelf books list` | Calls an operation of a running server, by default the one on this machine. Each API has a command, with its operations below it. |

An API cannot have the name of a command of the app. With a service `Client`, the program does not start, and it says what to rename.

`shelf --completions bash`, `zsh` or `fish` prints the completions of a shell.

## A CLI for your API

`hyper.cli.client` makes a program for the people who use your API. It needs the definition only, and no layer that answers it:

```rust
pub fn main() -> u8 needs { std.sys.Host } {
    provide { hyper_awslc.Live } { hyper.cli.client(Books.spec(), "shelf", "https://shelf.example.com") }
}
```

```sh
shelf books list --read true
shelf books get 7
shelf books add --title Dune
shelf books add --body @book.json
echo '{"title":"Dune"}' | shelf books add --body -
```

The first word is the API and the second is the operation, as in the program of the app itself.

- A parameter of the path is an argument by position. Every other parameter is a flag, and so is each field of a JSON or form body.
- A list takes its flag many times. A field that holds an object takes JSON.
- `--body` sets the whole body. A flag for a field replaces that field.
- A flag whose name is already used gets its place in front, such as `--body-url`.
- `--help` shows the docs, the rules and the values of a choice. A `hidden` operation is not there.

The program checks the input against the rules before it sends anything, and it prints every problem at once. A rule that is a function (`valid`) runs only on the server.

## The connection

These flags come after the name of the API, such as `shelf books list --url https://shelf.example.com`. A flag wins over its variable. The name of a variable starts with the name of the program.

| Flag | Variable | What it is |
| --- | --- | --- |
| `--url` | `SHELF_URL` | Where the API is |
| `--token` | `SHELF_TOKEN` | A bearer token |
| `--user` | `SHELF_USER` | `name:password` for basic auth |
| `--api-key` | `SHELF_API_KEY` | The API key. The flag is there when the spec says that callers sign in with a key. |
| `--header`, `-H` | | Any other header |
| `--timeout` | | Seconds to wait for the reply, 60 without it |

An auth plugin adds its way to sign in to the spec of the app, so `shelf books` knows it. `Books.spec()` does not have the plugins, so a program with `hyper.cli.client` adds the way itself, with `spec.add_scheme(..)`.

Prefer the variable for a secret, because other users of the machine can see the arguments of a process. No message of the program repeats a credential or the URL. The program sends a credential over plain `http://` when you give such a URL, and it does not follow a redirect.

## The output

In a pipe, and with `--json`, the reply is on the standard output as it came. On a terminal a list is a table. A failure goes to the standard error, as a JSON problem in a pipe and as text on a terminal.

| Exit code | Meaning |
| --- | --- |
| 0 | The reply was a success |
| 1 | The reply was a redirect, or something on this machine failed |
| 2 | The command line is wrong or breaks a rule. Nothing was sent. |
| 3 | There was no reply |
| 4 | `401` or `403` |
| 5 | `404` |
| 6 | Any other `4xx` |
| 7 | `5xx` |

## The security check

`shelf security` reads the spec and sends one request to a path that no operation has. It calls none of your operations.

| Check | Level | It finds |
| --- | --- | --- |
| `sec-start` | failure | A reason why the server does not start, such as [an order of the plugins](api.md#the-order-of-the-plugins) that cannot work |
| `sec-headers` | warning | Responses without `X-Content-Type-Options: nosniff` |
| `sec-mcp-auth` | warning | A `tool: true` operation that changes data without `auth` |
| `sec-csrf` | warning | An operation that changes data by a cookie and does not refuse other sites. `hyper.session` refuses them, and `csrf: "off"` turns that off. |
| `sec-auth-rate` | failure | An operation with `@hyper.meta(auth_endpoint: true)` that never answers `429`. The key `rate_limit` needs the plugin `hyper.rate_limit`. |
| `sec-auth-rate-by` | warning | A sign-in operation with a limit but without `rate_by: "address"`, where many accounts give many tries |

It sees a plugin by the failures that the plugin adds to the spec. It does not see the size limits, because they are not there.
