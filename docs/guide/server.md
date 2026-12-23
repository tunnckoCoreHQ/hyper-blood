---
title: Run a server
description: The address, the limits, a clean stop, and what every answer carries
---

# Run a server

`hyper.serve(8080)` listens on `127.0.0.1` until the process ends. `hyper.run` has options, and it stops cleanly:

```rust
pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, TodosInMemory, Todos.App } {
        hyper.run(hyper.Serve { port: 3000, public: true })?
    }
}
```

On `SIGINT` or `SIGTERM` it takes no new request, gives the open ones 5 seconds to finish, closes the port, and returns.

| Option | Default | What it does |
| --- | --- | --- |
| `port` | `8080` | The port |
| `public` | `false` | Listens on every IPv4 address of the machine. A container needs it. |
| `unix` | `""` | The path of a Unix socket, used in place of the port. The file must not exist yet. |
| `cert`, `key` | `""` | The PEM files of the certificate chain and its key. With both, the server speaks HTTPS. |
| `hsts_seconds` | `0` | Tells browsers for how long to use only HTTPS here. It needs `cert`. |
| `max_body` | 1 MiB | The largest body. `max_body` on a route replaces it for that route. A larger one gets `413`. |
| `request_ms` | `60000` | How long a whole request may take to arrive |
| `progress_ms` | `10000` | The longest pause between two parts of a request. After it the caller gets `408`. |
| `write_ms` | `30000` | How long a caller may take to read an answer |
| `max_conns` | `10000` | How many connections are open at once |
| `drain_ms` | `5000` | How long the open requests may take after a signal |

The head of a request has at most 8 KiB and 32 fields. A longer one gets `431`.

## HTTPS

With `cert` and `key` the server speaks TLS 1.3 with HTTP/1.1. The TLS and the cryptography of Blood are unaudited, so put a proxy such as Caddy in front of an app that matters.

A wrong file stops the app before it listens, and the error names the file.

## What every answer carries

These headers are on every answer of the app. An answer that sets one of them keeps its own value:

| Header | Value |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |
| `Permissions-Policy` | No camera, microphone, location or interest cohort |

The layer `hyper.PlainHeaders` turns them off, for an app behind a proxy that sets its own.

A path answers `HEAD` and `OPTIONS` by itself, and a method that it does not have gets `405` with `Allow`. A request with `X-HTTP-Method-Override`, a header like it, or the query key `_method` gets `400`.

## Redirects, files and what the caller accepts

| Function | What it does |
| --- | --- |
| `hyper.redirect(to, 303)` | Sends the caller to `to`. The status is `302` without the second argument. |
| `hyper.file("public/$name")` | Answers with a file, or `404`. It refuses `..`, a backslash and a NUL. |
| `hyper.accepts(c, ["application/json", "text/html"])` | Picks the type that the caller likes most, or `None` |
| `hyper.accepts_encoding(header, "br")` | Whether the caller takes this encoding |

`hyper.redirect` does not check where a target leads. Compare a target from the request with a list of your own.

## Limits

- **An operation cannot be interrupted.** The server is one thread and Blood runs an operation to its end, so there is no timeout for a slow one. Give each call to a database or another server its own timeout.
- **A trap ends the server.** Run it under a supervisor that starts it again.
- **The answers to a broken request are plain.** The server writes `400`, `408`, `413` and `431` before the app sees the request, so they have no safe headers and no problem document.
