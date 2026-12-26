---
description: CORS, security headers, files, a proxy, compression, health probes, logs, traces and metrics, and the order to put them in
---

# HTTP plugins

Each plugin is a layer with a config. The first one in `provide` is the closest to the API, and the last one sees the request first:

```rust
provide {
    std.sys.Host
    std.os.Libc
    std.tasks.PoolTasks
    http.DnsLookup
    std.Log.Null
    log.Stderr(log.Stderr.Config { format: .Json })
    BooksInMemory
    Books.App
    hyper.msgpack.Plugin
    hyper.static_files.Plugin(hyper.static_files.Config { root: "public" })
    hyper.proxy.Plugin(hyper.proxy.Config { target: "http://10.0.0.7:9000", prefix: "/upstream" })
    hyper.etag.Plugin(hyper.etag.Config {})
    hyper.compress.Plugin(hyper.compress.Config {})
    hyper.health.NoChecks
    hyper.health.Drain.Live
    hyper.health.Plugin(hyper.health.Config {})
    // Auth plugins go here.
    hyper.csp.Plugin(hyper.csp.Config {})
    hyper.cors.Plugin(hyper.cors.Config { origins: ["https://app.example.com"] })
    hyper.timing.Plugin(hyper.timing.Config {})
    hyper.ip_filter.Plugin(hyper.ip_filter.Config { deny: ["192.0.2.0/24"] })
    hyper.log.Plugin(hyper.log.Config {})
    hyper_otel.Metrics(hyper_otel.MetricsConfig { token })
    hyper_otel.Spans.Live("shelf")
    hyper_otel.Plugin(hyper_otel.Config {})
    hyper_peers.SocketPeers
} { hyper_otel.sending(otel.OtlpHttpConfig.from_env()?) { hyper.serve(8080)? }? }
```

Take out what you do not need, and keep the order of the rest:

- Compression comes after the ETag, so the tag is made from the original body.
- CORS comes after an auth plugin, because a preflight has no credentials, and a browser hides a `401` without CORS headers from the page.
- The log comes after the IP filter, so it has the refused requests too.
- The traces come after the log, so an event of the log has the id of its trace.
- `hyper_peers.SocketPeers` is the last one, because the others ask for the [address of the caller](api.md#the-address-of-the-caller).

The server refuses [an order that cannot work](api.md#the-order-of-the-plugins). The orders above are better, and the others work too.

The folder `examples/plugins` holds an app with all of them.

A plugin with a wrong config fails with `hyper.BadConfig` when the program starts. Blood prints only the name of an error that leaves `main`, here `blood failure: hyper.BadConfig`. Catch it to see which plugin refused, and why:

```rust
pub fn main() -> u8 needs { std.sys.Host } fails { std.sys.IoError, http.RouteConflict } {
    try {
        provide { BooksInMemory, Books.App, hyper.compress.Plugin(hyper.compress.Config { gzip_level: 77 }) } { hyper.serve(8080)? }
        0
    } catch {
        hyper.BadConfig { plugin, reason } => { std.sys.Stdio.eprintln("error: $plugin: $reason"); 1 },
        _ => ?,
    }
}
```

This one prints `error: compress: \`gzip_level\` is 1 to 9`.

## CORS

`hyper.cors` lets pages of other origins call the API. Without an origin in the list, it lets none.

| Field | Default | What it does |
| --- | --- | --- |
| `origins` | `[]` | The exact origins, such as `https://app.example.com` |
| `any_origin` | `false` | Every site may read the answers. Not together with `credentials` |
| `credentials` | `false` | The browser may send cookies |
| `methods`, `headers` | The common ones | What a preflight allows |
| `expose` | `""` | The response headers that a page may read |
| `max_age` | `600` | How many seconds a browser keeps a preflight |

`*` in `origins` is refused, and so is an origin with a path. Every answer has `Vary: Origin`, also an error and the answer to an origin that is not in the list.

## Security headers

`hyper.csp` sets `Content-Security-Policy`. The default blocks everything, which fits an API that sends no HTML. For HTML, replace directives by name:

```rust
hyper.csp.Plugin(hyper.csp.Config { nonce: true, directives: [("img-src", "'self'")] })
```

With `nonce: true`, each request gets a new nonce in `script-src` and `style-src`. An operation reads it with `hyper.csp.nonce(c)`. Do not give an answer with a nonce an `ETag` of your own, because the page in the browser cache has the old nonce.

`report_only` blocks nothing, and `report_uri` receives the reports. `referrer_policy`, `permissions_policy`, `opener_policy`, `embedder_policy` and `resource_policy` set the headers beside it.

## ETag

`hyper.etag` adds an `ETag` to each `200` answer to a `GET`, and answers `304` when the caller already has it. An `ETag` that the operation sets stays. An answer with `Cache-Control: no-store` gets none.

The operation still runs. The plugin saves the transfer, not the work.

## Compression

`hyper.compress` uses zstd or gzip, when the caller accepts one and the body has at least `min_bytes` (1024). Blood has no brotli encoder yet.

The size of a compressed answer can tell another site what is in it, when the browser sends its cookies along (the BREACH attack). So a request with a `Cookie` or with basic auth gets an answer without compression. Change that for one operation:

```rust
@hyper.get(path: "/catalog")
@hyper.meta(compress: "always")
fn catalog() -> Vec<Product>
```

Use `always` only when the answer holds no secret, or repeats nothing from the request. Use `never` for an answer that holds a secret beside input of the request.

## Static files

`hyper.static_files` serves the files of one folder, when no route answers the path:

```rust
hyper.static_files.Plugin(hyper.static_files.Config { root: "public", prefix: "/assets" })
```

| Field | Default | What it does |
| --- | --- | --- |
| `root` | | The folder. It has to exist when the program starts |
| `prefix` | `/` | Where the files are in the API |
| `index` | `index.html` | The file that answers for a folder |
| `fallback` | `""` | The file for a page that does not exist, for a single-page app |
| `cache_control` | `no-cache` | Use `public, max-age=31536000, immutable` for names with a hash |
| `precompressed` | `false` | Sends `app.js.zst`, `app.js.br` or `app.js.gz` in place of `app.js` |
| `dotfiles` | `false` | Lets names that start with a dot through |
| `max_bytes` | 32 MiB | The largest answer |

A path outside the folder, a hidden file, and a link that leads to one of them answer `404`. The plugin answers `304` and `206`. The fallback does not answer for a path with a dot in its last part, so a missing `app.js` stays a `404`.

An answer is in memory while it is sent. A file above `max_bytes` gets `413`, and a caller can still ask for parts of it with `Range`. Only trusted people should write to the folder: a folder that somebody replaces by a link during a request is not caught.

## MessagePack

With `hyper.msgpack.Plugin`, a caller that sends `Accept: application/msgpack` gets each JSON answer as MessagePack. A body with `Content-Type: application/msgpack` works for every operation that takes JSON, with the same schema and the same issues.

Problems stay JSON. A map with a key that is not a string, an extension type, and a number that is not finite get `400` with the code `invalid_msgpack`. A time becomes an RFC 3339 string, and binary data becomes a list of numbers.

## Timing

`hyper.timing` sends `Server-Timing`, which a browser shows in its network panel. An operation adds its own numbers:

```rust
let rows = hyper.timing.measure(mut c, "db", "Read the rows") { => read_rows() }
```

Every caller sees these numbers.

## Health

`hyper.health` answers three paths to `GET`:

- `/livez` is `200` while the process runs.
- `/readyz` is `503` when a required check fails, or when the app drains.
- `/healthz` also lists the checks.

A layer of `hyper.health.Checks` does the checks. `hyper.health.NoChecks` has none:

```rust
layer MyChecks: hyper.health.Checks needs { Db } {
    fn run() -> Vec<hyper.health.Check> {
        [hyper.health.Check { name: "db", ok: Db.ping(), message: "no answer" }]
    }
}
```

The message goes to the log, and to the caller only with `expose: true`. A check with `required: false` never makes the app unready. A check holds a [worker](server.md#slow-operations) while it runs, so give it a short timeout. The results are kept for `cache_ms` (1000).

After a signal to stop, `/readyz` answers `503` for `leave_ms` more milliseconds while the app goes on serving, so a load balancer looks elsewhere first. Set it above the interval of your probes. It is 0 at first, and then the server takes no new connection after the signal. `hyper.health.Drain.begin()` does the same at any other time, without a stop.

## IP filter

`hyper.ip_filter` answers `403` to an address that has no access:

```rust
hyper.ip_filter.Plugin(hyper.ip_filter.Config { allow: .Some(["10.0.0.0/8", "::1"]), deny: ["10.0.0.66"] })
```

`deny` is read before `allow`. With `allow`, every other address is refused, and an empty list lets nobody in. A rule that is not an exact address or network stops the start.

The address is [`hyper.client_ip`](api.md#the-address-of-the-caller). Without `hyper_peers.SocketPeers` or a trusted header the server does not start. An address that stays unknown for one request is refused.

## Proxy

`hyper.proxy` passes the requests below a prefix to another server, before your routes:

```rust
hyper.proxy.Plugin(hyper.proxy.Config { target: "http://10.0.0.7:9000/v2", prefix: "/files", strip_prefix: true })
```

| Field | Default | What it does |
| --- | --- | --- |
| `headers` | `[]` | Headers for the server, such as its key |
| `scheme` | `http` | What `X-Forwarded-Proto` says. Write `https` when TLS ends in front of the app |
| `timeout_ms` | `30000` | Then the caller gets `504` |
| `max_bytes` | 32 MiB | A larger answer becomes `502` |

- The headers of one connection stay here, and so do the `X-Forwarded-*` headers that the caller sent. The server gets the address that `hyper.client_ip` found.
- A path that a server could read as another one, such as one with `..`, `%2f` or `%25`, gets `400`.
- The plugin does no auth. The server behind it gets the cookies and the `Authorization` header of the caller.

For a URL that a caller chose, use `hyper.proxy.forward(c, url)` in an operation. It takes only `https` and only public addresses, also when a name points to a private one. It keeps the cookies, `Authorization` and the address of the caller here.

The whole answer is in memory before the caller gets it, so event streams and WebSockets do not pass. Each request holds a [worker](server.md#slow-operations) until the other server answers: keep `timeout_ms` low, and raise `workers` for a slow one. Each request opens a new connection. The server sees `User-Agent: blood`, and the answer to a `HEAD` has `Content-Length: 0`.

## Log

`hyper.log` writes one event for each request to `std.Log`. A layer such as `log.Stderr` of Blood's `log` package says where it goes and in which format:

```json
{"level":"info","msg":"request","fields":{"status":200,"duration_us":180,"request_id":"my-id","method":"GET","operation":"books_get","route":"/books/{id}","ip":"192.0.2.9","caller":"ada","auth":"jwt"}}
```

An operation adds fields with `hyper.log.set(mut c, "plan", "pro")`, and reads the id with `hyper.log.request_id(c)`. The answer carries it in `X-Request-Id`. A plain id that the caller sent is kept, unless `trust_request_id` is `false`.

The query, the body, the headers and the real path are never written, because they can hold secrets. A field with a name such as `password`, `token` or `cookie` gets the value `[redacted]`. A `4xx` is a warning and a `5xx` is an error.

## Traces and metrics

They are in a package of their own, `hyper_otel`, so an app without traces does not fetch OpenTelemetry. Add these lines to the `package.blood` of [Install](install.md), then run `blood pkg lock`:

```rust
deps: [
    Dep {
        name: "hyper_otel"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.4.0", path: "pkg/hyper_otel" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep { name: "otel", source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
]
```

`hyper` and `hyper_otel` have to be at the same commit. When you add `hyper_otel` later, run `blood pkg update` first.

`hyper_otel.Plugin` makes one span for each request, with the name `GET /books/{id}`. `hyper_otel.sending(config) { .. }` sends the spans to an OTLP collector from a second thread. `otel.OtlpHttpConfig.from_env()` reads the `OTEL_EXPORTER_OTLP_*` variables, and the default is `http://localhost:4318`.

- It continues the trace in `traceparent`. Set `accept_traceparent: false` for a public API, because any caller could choose the id.
- `ratio` is the part of the new traces that is recorded.
- `hyper_otel.traceparent(c)` is the header for a request to another service. The proxy sends it by itself.
- When the collector is away, a batch is tried again three times and then lost, with a warning in the log. A full queue drops new spans. A request never waits for the collector.

`hyper_otel.Metrics` answers `/metrics` for Prometheus with the histogram `http_server_request_duration_seconds`, by method, route and status. It needs a `token` of 16 characters or more, or `open: true` when the network already keeps strangers out.
