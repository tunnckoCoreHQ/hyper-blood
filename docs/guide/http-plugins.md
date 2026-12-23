---
title: HTTP plugins
description: CORS, security headers, static files, MessagePack, ETags, compression, timing and health probes, and the order to put them in
---

# HTTP plugins

Each plugin is a layer with a config. The first one in `provide` is the closest to the API, and the last one sees the request first:

```rust
provide {
    std.sys.Host
    std.Log.Null
    TodosInMemory
    Todos.App
    hyper.msgpack.Plugin
    hyper.static_files.Plugin(hyper.static_files.Config { root: "public" })
    hyper.etag.Plugin(hyper.etag.Config {})
    hyper.compress.Plugin(hyper.compress.Config {})
    hyper.health.NoChecks
    hyper.health.Drain.Live
    hyper.health.Plugin(hyper.health.Config {})
    hyper.csp.Plugin(hyper.csp.Config {})
    hyper.cors.Plugin(hyper.cors.Config { origins: ["https://app.example.com"] })
    hyper.timing.Plugin(hyper.timing.Config {})
} { hyper.serve(8080)? }
```

Keep this order. Compression comes after the ETag, so the tag is made from the original body. CORS comes after an auth plugin, because a preflight has no credentials and a browser hides a `401` without CORS headers from the page.

The folder `examples/plugins` holds an app with all of them.

A plugin with a wrong config fails with `hyper.BadConfig` when the program starts. Add it to the `fails` of `main`.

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

The message goes to the log, and to the caller only with `expose: true`. A check with `required: false` never makes the app unready. The server answers one request at a time, so give each check a short timeout. The results are kept for `cache_ms` (1000).

`hyper.health.Drain.begin()` makes `/readyz` answer `503`, so a load balancer sends no new requests before you stop.
