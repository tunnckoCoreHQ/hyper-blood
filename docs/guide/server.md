---
description: The address, the limits, a clean stop, and what every answer carries
---

# Run a server

Take the first row that fits:

| Your app | Start it with |
| --- | --- |
| Is a program with commands | [`hyper.cli.run`](cli.md). Its command `serve` also starts the server again after a trap. |
| Has WebSockets | [`hyper.run_sockets`](sockets.md). It has events and streams too. |
| Keeps answers open for events or streams | [`hyper.run_live`](live.md) |
| Needs options or workers | `hyper.run` |
| Is an example or a first try | `hyper.serve` |

`hyper.run`, `hyper.run_live` and `hyper.run_sockets` take the same options, and [`hyper.supervise`](#when-an-operation-traps) starts any of them again after a trap.

`hyper.serve(8080)` listens on `127.0.0.1` and runs one operation at a time. `hyper.run` has options and workers:

```rust
pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, std.tasks.PoolTasks, BooksInMemory, Books.App } {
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
| `cert`, `key` | `""` | The PEM files of the certificate chain and its key, for [HTTPS](#https) |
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

## A task beside the server

A task that you start before the server needs `hyper.stoppable` around both:

```rust
provide { std.sys.Host, std.tasks.PoolTasks, BooksInMemory, Books.App } {
    hyper.stoppable() {
        scope {
            let ticker = fork { tick() }
            defer std.tasks.Task.cancel(move ticker)
            hyper.run(hyper.Serve { port: 3000 })?
        }
    }?
}
```

A signal goes to any thread that does not hold it back. Without this, it ends the process on the thread of your task, and the open requests are cut off. While the block runs, only the server in it answers a signal, so it is not for a program without one.

`hyper_otel.sending` does this by itself.

A plugin can ask for more time: `fn stopping() -> u64` of `hyper.App` runs once after the signal, and gives the milliseconds for which the server takes new requests. A second signal does not wait for that.

## When the start fails

The program says why on standard error, once, and ends with exit code 1. Your `main` catches nothing:

```text
error: compress: `gzip_level` is 77, and takes 1 to 9
blood failure: hyper.BadConfig
```

The first line is from hyper, and the second one is from Blood, which prints only the name of an error that leaves `main`. More examples of the first line:

```text
error: cache: books_list: `soon` in `cache` is not a time such as `60s`
error: 127.0.0.1:8080: Address already in use. Stop the other server, or take another port.
error: two operations answer GET /books: change the path of one
error: store: `/data/shop.db`: sqlite: i/o error
```

- **No secret is in it.** A key or a password is only named. A URL or a path that can hold one, such as `https://user:password@host`, is left out too.
- **Do not print it again.** A `main` that catches the error, for another exit code, finds the reason already on standard error.
- **Some errors stay bare**, and then you read only `blood failure:` with a name: the errors of your own code, of Blood, and of its packages, such as `otel.Error`. The functions of `hyper.jose` that read one key or one token, such as `Signer.from_jwk`, and `hyper.circuit.Config.check` say nothing either, because an operation can call them for each request.

An error of ours that stays bare can say its reason with `hyper.stopped`, and an error of yours too when it has the trait `hyper.StartError`:

```rust
fn signer_of(jwk: str) -> hyper.jose.Signer needs { crypto.Crypto, std.sys.Stdio } fails { hyper.jose.Error } {
    hyper.jose.Signer.from_jwk(jwk) catch { e => fail hyper.stopped(e) }
}
```

## When an operation traps

A trap ends the process: an index out of range, a sum that does not fit, a division by zero, a recursion that is too deep, or a memory that is full. Blood cannot catch it. So `hyper.supervise` runs the server in a child process and starts a new one:

```rust
pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host } {
        let .Some(options) = hyper.supervise(hyper.Serve { port: 3000, public: true })? else { return }
        provide { std.tasks.PoolTasks, BooksInMemory, Books.App } { hyper.run(options)? }
    }
}
```

`hyper.supervise` starts your program again as the child. There it returns the options, and in the parent it returns `None` after a clean stop. What comes before it runs in both, so call it first. `shelf serve` of [the command line](cli.md) does all this by itself.

The log has the line of the trap, and then what the parent did:

```text
blood trap: bounds_check in shelf.BooksInMemory at main.blood:29: index 9 out of bounds for len 3
hyper: child 0 ended after 80211 ms (a trap ended it, exit code 101). It starts again.
```

- **What is lost.** Every request that is open in that child, and what your layers and `hyper.store.Memory` kept in memory. With one child, new connections are refused until the port is open again.
- **A child that dies at once** starts after a pause, which grows to 1 second.
- **A start that fails** is not repeated: a port in use, a wrong certificate, or an error of your `main`. The child [says why](#when-the-start-fails), and the program ends with its exit code.
- **A signal** to the parent stops the children as described above. A second signal ends them at once, also when an operation still runs.
- **No child stays behind**, also when the parent is killed.
- **The rights stay the same.** The app needs nothing new in its `package.blood`.

### More than one child

`hyper.supervise(options, 4)` and `shelf serve --children 4` run four children on one port. The first one starts alone, and the others follow when it answers. Then a trap costs only the requests of one of them, and no connection is refused.

Each child has its own memory. A book that one child added to `BooksInMemory` is missing in the next one, so keep the data in a database or in a [store](store.md) that they share, such as `hyper_sqlite.Store`. The start refuses a plugin that needs a shared store and has `hyper.store.Memory`: the sessions, the rate limit, the idempotency keys, the webhooks and the sign-in plugins.

The start also refuses `run_live`, `run_sockets` and a Unix socket with more than one child. Work that must run once, such as [cron jobs](cron.md) without a shared store, belongs in the child where `options.child.index` is 0.

### What a trap costs

This is a laptop that also did other work, with 1,500 requests per second for 10 seconds. Each operation takes 2 ms, and one more request each second traps. `bun bench/crash.ts` repeats it.

| Server | Lost of 15,000 | Serves again after |
| --- | --- | --- |
| `hyper.run` alone | 14,253 (95%) | never |
| 1 child | 151 (1%) | 9 ms |
| 2 children | 26 (0.17%) | 2 ms |
| 4 children | 11 (0.07%) | under 1 ms |

With one child, two of three lost requests were refused while the new child started. With several, a connection that still waits for the child that died is lost too, because each child has its own queue.

## Slow operations

`hyper.run` has one thread with the sockets and 8 others, the workers. A slow query or a call to another server holds one worker, and the other requests go on. This needs `std.tasks.PoolTasks` in `provide`.

Two operations can therefore run at the same moment. That is why an API is a `shareable service`: the compiler refuses a layer whose state two threads could break. Keep the state in `std.sync.Atomic`, or in a `std.sync.Mutex` as `BooksInMemory` does:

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

### One slow kind of request

Without a limit, 8 calls of one slow operation take all 8 workers, and every other request waits. `max_running` says how many calls of an operation may run at once:

```rust
@hyper.get(path: "/report")
@hyper.meta(max_running: "6")
fn report() -> str
```

```rust
provide { std.sys.Host, std.tasks.PoolTasks, BooksInMemory, Books.App, hyper.concurrency.Plugin(hyper.concurrency.Config {}) } {
    hyper.run(hyper.Serve {})?
}
```

The next call gets `503` with `Retry-After: 1` and the code `operation_busy`. In a test, 20 calls of 2 seconds came at once. A fast request then waited 3.8 seconds without the limit, and 7 ms with it.

`Config { limit: 6 }` gives every operation that says nothing the same limit, each with its own count. Keep a limit below `workers`, or it frees none. The count is for one process, so each [child](#more-than-one-child) has its own. Put the plugin right after the API, so that an answer from a cache does not count.

### What stays on the thread of the sockets

A route with `stream: true` runs on the thread of the sockets, because only that thread can keep an answer open. Such an operation must return quickly.

The way to a worker and back takes longer than a very small operation. So `hyper.run` measures each route. After 32 runs below 0.05 ms, the thread of the sockets runs the operation itself. When a run then takes more than about a millisecond, a worker takes over the sockets, so the others wait for 1 to 2 milliseconds and not for the operation. The route goes to the workers again until it is fast for a while. You have nothing to declare.

This holds for a port without HTTPS. With HTTPS, a Unix socket, `hyper.run_live` or `hyper.run_sockets`, every operation goes to a worker. There, `quick: true` on a route keeps an operation that never waits on the thread of the sockets:

```rust
@derive(hyper.Api)
pub shareable service Health {
    @hyper.get(path: "/health", quick: true)
    fn health() -> str
}
```

On a port, `quick: true` still saves some CPU time for each request, and more when a client sends several requests at once on one connection. But it is a promise: while a quick operation runs, nobody else gets an answer. So it must not call a database, a file or another server. The plugins of the app run on the same thread for this route, so leave it out when one of them waits, such as sessions in Redis.

With `workers: 0` every operation runs on the thread of the sockets, one after the other. That suits an app whose operations are very short and never wait. `hyper.serve` always works like this.

The page [Benchmarks](benchmarks.md) has the numbers for small operations. For one that computes for about 0.2 ms, a rough measurement on a laptop with 12 threads gave 5.5k requests per second with `workers: 0` and 21.9k with `workers: 8`.

## HTTPS

`hyper.run_tls`, `hyper.run_live_tls` and `hyper.run_sockets_tls` are the same three with TLS 1.3 and HTTP/1.1. They need `cert` and `key`, and [a layer for TLS](cryptography.md) in `provide`:

```rust
pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, std.tasks.PoolTasks, hyper_awslc.Live, BooksInMemory, Books.App } {
        hyper.run_tls(hyper.Serve { port: 443, public: true, cert: "cert.pem", key: "key.pem" })?
    }
}
```

`hyper.run` refuses a certificate, so an app never serves plain HTTP by mistake. The code of Blood around AWS-LC is unaudited, so put a proxy such as Caddy in front of an app that matters.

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

- **An operation cannot be interrupted.** Blood runs an operation to its end, so there is no timeout for a slow one, and it keeps its worker also when the caller has left. Give each call to a database or another server its own timeout.
- **A stop waits for the operations that run.** After `drain_ms` the callers are cut off, but the process ends only when the last operation returns.
- **Without `max_running`, one slow kind of request can take every worker.** The others then wait in the queue. [The plugin `hyper.concurrency`](#one-slow-kind-of-request) limits it.
- **A trap ends every open request of its process.** [`hyper.supervise`](#when-an-operation-traps) starts the server again. `hyper.serve` and `hyper.run` alone do not.
- **The answers to a broken request are plain.** The server writes `400`, `408`, `413`, `431` and the `503` of a full queue before the app sees the request, so they have no safe headers and no problem document.
