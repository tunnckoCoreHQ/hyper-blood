---
description: Operations as tools for models, over HTTP and over standard input and output
---

# MCP

The operations with `tool: true` become tools of the [Model Context Protocol](https://modelcontextprotocol.io). No operation is a tool by default, and one with `hidden: true` never is. An operation whose answer [stays open](live.md) is not one either, because a tool call has one whole answer.

```rust
provide { std.sys.Host, BooksInMemory, Books.App, hyper.mcp.Mcp(hyper.mcp.Options {}) } { hyper.serve(8080)? }
```

The server is at `/mcp`. It speaks the protocol `2025-11-25`, and the versions `2025-06-18`, `2025-03-26`, `2024-11-05` and `2024-10-07` with older clients.

## What a tool looks like

- **Name:** `Endpoint.id()`, such as `books_get`.
- **Description:** the doc comment of the operation. Write it for a model that has to choose a tool.
- **Arguments:** each parameter under its name, and the body as `body`. A cookie and the header `Authorization` are never arguments, because they come from the caller.
- **Result:** the reply as text and as structured content. A reply that is not an object is in the member `result`, because the protocol wants an object.
- **Hints:** a `GET` is read-only. Every other method is marked as one that can destroy data, so a client asks before it calls it.

A failure is a tool error that holds the problem with its `code` and `fix`, so the model can correct the call.

A raw body, such as `Vec<u8>`, is base64 in the arguments.

## Plugins and access

A tool call becomes an HTTP request in memory. It goes through the plugins, the access rules and the checks of the operation, with the headers of the MCP request, such as `Authorization` and `Cookie`. The headers that describe the MCP request itself, such as `Host`, `Origin` and `Idempotency-Key`, stay behind.

Put `Mcp` last in `provide`. A plugin after it sees only the request to `/mcp`, and not the operation. An auth plugin that reads a header works on either side. The [OAuth guard](oauth-api.md) goes after `Mcp`, because its tokens and proofs are for the address `/mcp`.

| Option | What it does |
| --- | --- |
| `path` | Where the server is. The default is `/mcp` |
| `allowed_origins` | Web pages that may call the server. Loopback pages and clients without `Origin` always may |
| `auth: true`, `scopes` | Every message needs a known caller. The auth plugin must be after `Mcp` then |
| `resource_metadata` | The URL of the protected-resource metadata. A tool that needs a caller then answers `401` or `403` with `WWW-Authenticate`, and the client can sign in |
| `instructions` | What a model should know about all tools. The default is the description of the API |
| `max_body` | The largest message in bytes. The default is 1 MiB |

## Standard input and output

A client on the same machine can start your app as a process. The command `shelf mcp` of an [app with commands](cli.md) does this, and it needs no `Mcp` in `provide`.

Without the commands, call the server yourself. Nothing else may write to standard output then:

```rust
provide { std.sys.Host, BooksInMemory, Books.App } { hyper.mcp.serve_stdio(hyper.mcp.StdioOptions {})? }
```

`StdioOptions.headers` holds header lines for each call, such as `Authorization: Bearer ..`, because standard input has none.

## Connect a client

Claude Code, over HTTP and over standard input. It fills in `${SHELF_TOKEN}` when it connects, so the key is not in the file that this writes:

```sh
claude mcp add --scope project --transport http shelf http://127.0.0.1:8080/mcp --header 'Authorization: Bearer ${SHELF_TOKEN}'
claude mcp add --scope project shelf -- "$PWD/shelf" mcp
```

Codex, over HTTP:

```sh
codex mcp add shelf --url http://127.0.0.1:8080/mcp --bearer-token-env-var SHELF_TOKEN
```

The header and the variable are only for an app with [keys](sign-in.md#api-keys).

## Let a person have the last word

An agent can work on a draft, and a person merges it. The merge is an operation without `tool: true`, and with a scope that the key of the agent does not have:

```rust
@hyper.post(path: "/draft/books", status: 201, tool: true, scopes: "draft")
fn add(book: NewBook) -> Book

/// Puts the draft on the shelf, when it is still the one that you read.
@hyper.post(path: "/draft/merge", scopes: "merge")
fn merge(version: u64) -> Vec<Book>
```

- Without `tool: true` it is not in the list of tools, and a call by name is an unknown tool.
- The scope is for the rest of HTTP, because an agent with a key can also send a plain request.
- The person names the version of the diff. When the agent changed the draft in between, the merge is refused.

[`examples/shelf_mcp`](https://github.com/tunnckoCoreHQ/hyper-blood/tree/master/examples/shelf_mcp) is the whole app: a bookshelf in a file, a tool that shows the diff, a key for the agent and a password for the person. An agent that can run commands as your user can also change the file itself, so give such an agent HTTP only and another user.

## Resources

A `GET` tool is also a resource, at `api://` and its path: `api:///books`, or the template `api:///books/{id}`. An operation that needs a header is only a tool.

## Audit

The id of a tool is the name of its service and of its function, such as `books_get`. The server does not start when two operations have the same one.

`hyper.mcp.audit(Books.spec()).text()` lists the tools, and names the ones that change data without `auth: true`. Run it before you ship.

## Tools for the developer

You build an app, and a coding agent on the same machine helps you. With `--dev`, the command `shelf mcp` gives that agent three more tools beside the tools of the app:

```sh
claude mcp add shelf-dev -- shelf mcp --dev
```

Claude Code starts the program itself, so `shelf` must be on the `PATH`, or the line needs its full path. After a new build, connect again with `/mcp`.

| Tool | What it shows |
| --- | --- |
| `list_routes` | Every operation, also the ones that are no tool. A `hidden` operation is not there |
| `get_route` | One operation by `method` and `path`: its schemas, access and failures |
| `audit_tools` | The [audit](#audit) |

The three only read the definition. The tools of the app are there too and call the real operations.

- **Only over standard input and output:** the plugin `Mcp` has no option for these tools, so no caller over HTTP can get them.
- **The names are taken:** when a tool of the app has one of these names, `shelf mcp --dev` does not start and says which operation to rename. Without `--dev` the name is free.
- **Without the commands:** `hyper.mcp.StdioOptions { dev: true }` does the same for `serve_stdio`.

## Limits

- The server has no sessions and never speaks first. It sends no progress, no log messages and no change notices, and a `GET` on `/mcp` answers `405`.
- It refuses a JSON-RPC batch, which only the protocol `2025-03-26` has.
- The tools for the developer do not record or replay requests.
