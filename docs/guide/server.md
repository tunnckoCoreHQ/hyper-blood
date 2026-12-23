---
title: Run a server
description: The address, the limits, a clean stop, and what every answer carries
---

# Run a server

`hyper.serve(8080)` listens on `127.0.0.1` until the process ends. `hyper.run` has options, and it stops cleanly:

```rust
pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, std.tasks.PoolTasks, TodosInMemory, Todos.App } {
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
| `workers` | `8` | How many threads run the operations, at most what the machine allows |
| `queue` | `1000` | How many requests may wait for a worker. One more gets `503`. |
| `max_body` | 1 MiB | The largest body. `max_body` on a route replaces it for that route. A larger one gets `413`. |
| `request_ms` | `60000` | How long a whole request may take to arrive |
| `progress_ms` | `10000` | The longest pause between two parts of a request. After it the caller gets `408`. |
| `write_ms` | `30000` | How long a caller may take to read an answer |
| `max_conns` | `10000` | How many connections are open at once |
| `drain_ms` | `5000` | How long the open requests may take after a signal |

The head of a request has at most 8 KiB and 32 fields. A longer one gets `431`.

## Slow operations

`hyper.run` reads and writes the sockets on one thread and runs the operations on 8 others, the workers. A slow query or a call to another server holds one worker, and the other requests go on. This needs `std.tasks.PoolTasks` in `provide`.

Two operations can therefore run at the same moment. That is why an API is a `shareable service`: the compiler refuses a layer whose state two threads could break. Keep the state in `std.sync.Atomic`, or in a `std.sync.Mutex` as `TodosInMemory` does:

```rust
@derive(hyper.Api)
pub shareable service Visits {
    @hyper.post(path: "/visits")
    fn visit() -> u64
}

pub layer VisitsLive: Visits {
    let seen: std.sync.Atomic<u64> = std.sync.Atomic.new<u64>(0)
    fn visit() -> u64 { seen.fetch_add(1, .SeqCst) + 1 }
}
```

A mutex protects one access and not two. For "read, then write" across two calls, use `swap` or `incr` of the [store](store.md).

When every worker is busy, `queue` requests wait, and the next one gets `503` with `Retry-After: 1`. Raise `workers` when the operations mostly wait for something else.

A route with `stream: true` runs on the thread of the sockets, because only that thread can keep an answer open. Such an operation must return quickly.

The way to a worker and back takes longer than a very small operation. For one that never waits, such as a lookup in memory, write `quick: true` on the route. It then runs on the thread of the sockets too:

```rust
@derive(hyper.Api)
pub shareable service Health {
    @hyper.get(path: "/health", quick: true)
    fn health() -> str
}
```

While a quick operation runs, nobody else gets an answer. So it must not call a database, a file or another server. The plugins of the app run on the same thread for this route, so leave it out when one of them waits, such as sessions in Redis.

With `workers: 0` every operation runs on the thread of the sockets, one after the other. That suits an app whose operations are very short and never wait. `hyper.serve` always works like this.

The page [Benchmarks](benchmarks.md) has the numbers for small operations. A rough measurement on a laptop with 12 threads that was busy with other work, in requests per second:

| Operation | `workers: 0` | `workers: 8` |
| --- | --- | --- |
| Returns a text | 55k | 41k |
| Computes for about 0.2 ms | 5.5k | 21.9k |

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

- **An operation cannot be interrupted.** Blood runs an operation to its end, so there is no timeout for a slow one. Give each call to a database or another server its own timeout.
- **A stop waits for the operations that run.** After `drain_ms` the callers are cut off, but the process ends only when the last operation returns.
- **One slow kind of request can take every worker.** The others then wait in the queue. There is no limit for each route.
- **A trap ends the server.** Run it under a supervisor that starts it again.
- **The answers to a broken request are plain.** The server writes `400`, `408`, `413`, `431` and the `503` of a full queue before the app sees the request, so they have no safe headers and no problem document.
