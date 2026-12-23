---
title: Command line
description: One entry for your app, and a CLI for your API from the same definition
---

# Command line

An app needs one line in `main` to get its commands:

```rust
pub fn main() -> u8 needs { std.sys.Host } {
    provide { TodosInMemory, Todos.App } { hyper.cli.run("todos") }
}
```

| Command | What it does |
| --- | --- |
| `todos serve` | Serves the app on `127.0.0.1`. The port comes from `--port`, then `PORT`, then the second argument of `run`, which is 8080. |
| `todos mcp` | Serves the [MCP tools](mcp.md) over the standard input and output. `--token` or `TODOS_TOKEN`, and `--header`, go with each call. |
| `todos routes` | Lists every operation with its access. `--json` prints JSON. |
| `todos openapi` | Prints the [OpenAPI document](openapi.md). `--server URL` names a server in it. |
| `todos client typescript` | Writes a [typed client](clients.md) to the folder `--out`, and prints its path. |
| `todos security` | Checks the app for unsafe settings. `--check` exits with 1 when a check fails, for CI. |
| `todos call` | Calls an operation of a running server, by default the one on this machine. |

`todos --completions bash`, `zsh` or `fish` prints the completions of a shell.

## A CLI for your API

`hyper.cli.client` makes a program for the people who use your API. It needs the definition only, and no layer that answers it:

```rust
pub fn main() -> u8 needs { std.sys.Host } {
    hyper.cli.client(Todos.spec(), "todos", "https://todos.example.com")
}
```

```sh
todos todos list --done true
todos todos get 7
todos todos add --title milk
todos todos add --body @todo.json
echo '{"title":"milk"}' | todos todos add --body -
```

The first word is the API and the second is the operation. `todos call` of an app binary takes the same words after `call`.

- A parameter of the path is an argument by position. Every other parameter is a flag, and so is each field of a JSON or form body.
- A list takes its flag many times. A field that holds an object takes JSON.
- `--body` sets the whole body. A flag for a field replaces that field.
- A flag whose name is already used gets its place in front, such as `--body-url`.
- `--help` shows the docs, the rules and the values of a choice. A `hidden` operation is not there.

The program checks the input against the rules before it sends anything, and it prints every problem at once. A rule that is a function (`valid`) runs only on the server.

## The connection

A flag wins over its variable. The name of a variable starts with the name of the program.

| Flag | Variable | What it is |
| --- | --- | --- |
| `--url` | `TODOS_URL` | Where the API is |
| `--token` | `TODOS_TOKEN` | A bearer token |
| `--user` | `TODOS_USER` | `name:password` for basic auth |
| `--api-key` | `TODOS_API_KEY` | The API key. The flag is there when the spec says that callers sign in with a key. |
| `--header`, `-H` | | Any other header |
| `--timeout` | | Seconds to wait for the reply, 60 without it |

An auth plugin adds its way to sign in to the spec of the app, so `todos call` knows it. `Todos.spec()` does not have the plugins, so a program with `hyper.cli.client` adds the way itself, with `spec.add_scheme(..)`.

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

`todos security` reads the spec and sends one request to a path that no operation has. It calls none of your operations.

| Check | Level | It finds |
| --- | --- | --- |
| `sec-headers` | warning | Responses without `X-Content-Type-Options: nosniff` |
| `sec-mcp-auth` | warning | A `tool: true` operation that changes data without `auth` |
| `sec-csrf` | warning | An operation that changes data by a cookie and does not refuse other sites. `hyper.session` refuses them, and `csrf: "off"` turns that off. |
| `sec-auth-rate` | failure | An operation with `@hyper.meta(auth_endpoint: true)` that never answers `429`. The key `rate_limit` needs the plugin `hyper.rate_limit`. |
| `sec-auth-rate-by` | warning | A sign-in operation with a limit but without `rate_by: "address"`, where many accounts give many tries |

It sees a plugin by the failures that the plugin adds to the spec. It does not see the size limits, because they are not there.
