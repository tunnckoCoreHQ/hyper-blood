---
description: Operations, parameters, schemas, failures and plugins
---

# Define an API

An API is a service with a route on each operation. A layer answers the operations, and `Books.App` serves them. The service is `shareable`, because a server can run [two operations at the same moment](server.md#slow-operations).

```rust
@derive(hyper.Api)
@hyper.api(prefix: "/v1", title: "Books", version: "1.0.0")
pub shareable service Books {
    /// One book.
    @hyper.get(path: "/books/{id}")
    @hyper.docs(id: "The id of the book.")
    fn get(id: u64) -> Book fails { BookError }
}

pub layer BooksInMemory: Books {
    fn get(id: u64) -> Book fails { BookError } {
        if id == 1 { Book { id, title: "Dune" } } else { fail .BookMissing { id } }
    }
}

pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, BooksInMemory, Books.App } { hyper.serve(8080)? }
}
```

## Parameters

A parameter comes from the path when the path names it. Else it comes from the query on `GET`, `HEAD`, `DELETE` and `OPTIONS`, and from the JSON body on the other methods. An attribute on the operation says otherwise:

| Attribute | Where the value comes from |
| --- | --- |
| `@hyper.query_params(tags: "tag")` | The query key `tag` |
| `@hyper.query_struct(page)` | Each field of a struct as a query key |
| `@hyper.headers(tenant: "X-Tenant")` | A header |
| `@hyper.cookies(sid)` | A cookie |
| `@hyper.form(login)` | A form body |
| `@hyper.raw_body(bytes)` | The body as `Vec<u8>` |

`Option<T>` makes a parameter optional, and `Vec<T>` takes it many times. A list that is not there is an empty one, also in a struct for a query or a form. In a header, the items stand in one line with commas or in several lines. These types need no attribute: `hyper.Ctx`, `hyper.Principal`, `Option<hyper.Principal>` and `http.Request`.

## Schemas

`@derive(hyper.Schema)` on a struct or an enum writes its JSON codec, its description and its checks.

```rust
@derive(hyper.Schema)
@hyper.Schema(rename_all: "camelCase")
pub struct NewBook {
    /// The title on the cover.
    @hyper.Schema(min_len: 1, max_len: 200) pub title: str,
    @hyper.Schema(min: 1, max: 5) pub priority: u8 = 3,
    @hyper.Schema(format: "email") pub owner: Option<str>,
}
```

The rules are `min`, `max`, `min_len`, `max_len`, `pattern` and `format`. The formats `email`, `uuid`, `uri`, `date`, `date-time`, `ipv4`, `hostname` and `secret` are checked. A refined type, such as `type Port = u16 where 1 <= self && self <= 65535`, works for a field and for a parameter.

A rule that these cannot say is a function. `message` is what the caller reads:

```rust
fn is_sku(x: str) -> bool { if SKU is .Some(m) { regex.is_match(m, x) } else { false } }

@derive(hyper.Schema)
pub struct Item {
    @hyper.Schema(valid: is_sku, message: "must look like ab-12") pub sku: str,
}
```

`pattern` compiles its expression on each check. On a busy route, use a function with a matcher in a `const`, which Blood compiles at build time. Your code then names `regex`, so add `Dep { name: "regex", source: .Blood }` to the `deps` of your `package.blood`:

```rust
const SKU: Option<regex.Matcher> = sku()
fn sku() -> Option<regex.Matcher> { (try regex.Matcher.compile("^[a-z]+-[0-9]{2,4}$", regex.CompileOptions {})).ok() }
```

A `pattern` that is no regular expression stops the build. The outputs describe `pattern`. They cannot run a function, so they show its `message` in the description of the field.

Input that breaks a rule gets `400` with the code `validation_failed`. It lists every issue at once, 100 at most, and each one names its place:

```json
{
  "title": "Bad Request",
  "status": 400,
  "code": "validation_failed",
  "issues": [{ "path": "body.title", "code": "too_short", "message": "must have at least 1 characters" }]
}
```

A body that is no JSON gets `400` with the code `invalid_json`, and one that nests deeper than 128 levels gets `json_too_deep`.

`hyper.validate` checks a JSON value against a description, without the Blood type:

```rust
let (ty, defs) = hyper.describe<NewBook>()
let issues = hyper.validate(std.json.Value.parse(text)?, ty, defs)
```

## Failures

An error that an operation may answer with derives `hyper.Failure`. The doc comment is the message. The fields of the error never reach the caller.

```rust
@derive(hyper.Failure)
pub enum BookError {
    /// There is no book with this id.
    @hyper.Failure(status: 404) BookMissing { id: u64 },
}
```

## Access

`auth: true` on a route, or on `@hyper.api(..)` for all of them, needs a known caller. So does a parameter of the type `hyper.Principal`, also without `auth: true`. `scopes: "books:read books:write"` needs a caller with every scope. Without an auth plugin such a route answers `401`, so a plugin that you forget never opens a route.

## Plugins

A plugin is a layer that wraps the app. The first one in `provide` is the closest to the API. The last line `..` passes everything on that the plugin does not change:

```rust
layer Timing: hyper.App needs { hyper.App } {
    fn handle(mut c: hyper.Ctx) -> http.Response {
        c.set_header("X-Served-By", "shelf")
        hyper.App.handle(mut c)
    }
    ..
}
```

### The headers of an answer

An operation can put a header on its response, or give it to `c.set_header`. A plugin finds both with one call, and changes both with another:

```rust
layer Languages: hyper.App needs { hyper.App } {
    fn handle(mut c: hyper.Ctx) -> http.Response {
        let answer = hyper.App.handle(mut c)
        c.vary(mut answer, "Accept-Language")
        if c.reply_header(answer, "Cache-Control") is .None { c.set_reply(mut answer, "Cache-Control", .Some("no-cache")) }
        answer
    }
    ..
}
```

- `c.reply_header(answer, name)` gives the header as the caller will get it. Several lines come as one, with commas.
- `c.set_reply(mut answer, name, value)` replaces every line of it, and `.None` takes it away.
- `c.vary(mut answer, name)` adds a name to `Vary`.
- `c.mark()` before the inner app, and `c.set_since(mark)` after it, tell the headers of the inner app from those of the plugins outside. `c.rewind(mark)` forgets them, for a plugin that sends another answer.

`c.is_whole(answer)` says whether the caller gets all of it now. Events, a [body in parts](live.md#a-body-in-parts) and a WebSocket stay open, and their response looks like an empty one. So a plugin that keeps or changes a body leaves such an answer alone.

### Paths, settings and failures of a plugin

A plugin with a path of its own lists it in a `hyper.OwnPaths`:

```rust
fn status_path() -> hyper.OwnPaths { hyper.OwnPaths.new("shelf.status", [hyper.OwnPath { at: 0, method: .Get, path: "/status" }]) }

layer Status: hyper.App needs { hyper.App } {
    let paths: hyper.OwnPaths = status_path()

    fn routes(mut b: http.RouterBuilder) fails { http.RouteConflict } { hyper.App.routes(mut b)?; paths.add(mut b)? }
    fn handle(mut c: hyper.Ctx) -> http.Response {
        if paths.at(c) is .None { return hyper.App.handle(mut c) }
        http.Response.text(200, "fine")
    }
    ..
}
```

- `at` is what `paths.at(c)` gives, so a plugin with many paths can match on it. Two paths can share one.
- The first argument is a name that no other plugin has.
- `max_body` limits the body of a path. A `GET` takes none.
- `paths.guard_themselves(mut s)` in `spec()` says that these paths need no CSRF token of `hyper.session`. Write it only when the plugin finds out by itself that another site sent a request.
- A worker answers these paths, so a slow one holds up nobody. A route that you add to the router by yourself runs on the thread of the sockets, and a server with workers answers `500` with the code `route_not_on_worker` there.

A plugin can have settings for one operation, such as `@hyper.meta(max_size: "10")`. `hyper.settings` reads them once at the start, by route:

```rust
fn size_of(e: hyper.Endpoint) -> Option<u64> fails { hyper.BadSetting } {
    e.setting<u64>("max_size", "a number", { t => (try std.num.parse_u64(t)).ok() })?
}
fn sizes() -> Map<u32, u64> needs { hyper.App, std.sys.Stdio } fails { hyper.BadConfig } { hyper.settings<u64>("max_size", { e => try size_of(e) })? }

layer MaxSize: hyper.App needs { hyper.App, std.sys.Stdio } fails { hyper.BadConfig } {
    let limits: Map<u32, u64> = sizes()?

    fn spec() -> hyper.Spec {
        let s = hyper.App.spec()
        s.fails_on(limits, [hyper.FailureSpec { status: 413, code: "body_too_large", message: "The body is too large." }])
        s
    }
    fn handle(mut c: hyper.Ctx) -> http.Response {
        let .Some(limit) = limits.lookup(c.route()) else { return hyper.App.handle(mut c) }
        if c.req.body_bytes().len() > limit { return hyper.problem(413, "body_too_large", "The body is too large.") }
        hyper.App.handle(mut c)
    }
    ..
}
```

- A text that makes no sense stops the start, and the reason names the operation, the key and the text.
- `s.fails_on(limits, ..)` adds the failure to the operations in the map and to no other, so every output says the same as the plugin does.
- An operation can fail with `hyper.BadSetting` for a rule of its own, such as two keys that need each other.
- For the config of the plugin itself, write `fail hyper.refused("max_size", "`size` is 0, and takes 1 or more")`. It writes the reason and gives a `hyper.BadConfig`. Name a setting that can hold a secret, and leave its value out. For a URL or a path, `hyper.shown(text)` leaves out one that can hold a password or a token.

A plugin that answers by itself, such as with `429`, adds that failure to the operations in its `spec()`, so that every output shows it. An auth plugin adds how callers sign in:

```rust
layer Limit: hyper.App needs { hyper.App } {
    fn spec() -> hyper.Spec {
        let s = hyper.App.spec()
        s.add_failure(hyper.FailureSpec { status: 429, code: "rate_limited", message: "Too many requests." })
        s.add_scheme(hyper.Scheme { name: "key", proof: .ApiKey { at: .Header, name: "X-Api-Key" } })
        s
    }
    ..
}
```

`Endpoint.add_failure` adds it to one operation, for a plugin that guards only some of them.

### A plugin that finds the caller

Such a plugin sets `c.principal`, and the app refuses who lacks a scope. The plugin never writes the header `WWW-Authenticate`. It says once what its challenge is, and `c.deny` notes what was wrong with a credential:

```rust
layer Badge: hyper.App needs { hyper.App } {
    fn spec() -> hyper.Spec {
        let s = hyper.App.spec()
        s.add_scheme(hyper.Scheme { name: "badge", proof: .Bearer { format: "" } })
        s.add_challenge(hyper.Challenge { scheme: "Bearer", params: [("realm", "books")], names_scopes: true })
        s.add_failure(hyper.auth.refusal("badge"))
        s
    }
    fn handle(mut c: hyper.Ctx) -> http.Response {
        if c.principal is .None {
            if hyper.auth.credential(c, "Bearer") is .Some(badge) {
                if badge != "ada" {
                    c.deny("Bearer", "invalid_token", "Nobody has this badge.")
                    return hyper.auth.refused("badge")
                }
                c.principal = .Some(hyper.Principal { subject: "ada", scopes: [], scheme: "badge" })
            }
        }
        hyper.App.handle(mut c)
    }
    ..
}
```

- Each `401` then names every way to sign in, in one line and with `Bearer` first. The order of the plugins does not matter.
- Two plugins with the same scheme share one challenge.
- With `names_scopes`, a refusal names the scopes of the operation, and a `403` for a missing scope says `insufficient_scope`. A `403` for another reason has no challenge.
- An answer that has the header already keeps it.

## The address of the caller

`hyper.client_ip(c)` is the IP address of the caller, or `""` when it is unknown. It never reads a header by default, because any client can send `X-Forwarded-For`.

`hyper_peers.SocketPeers` reads the address from the socket. It asks the C library, so it is in [a package of its own](install.md#the-packages-beside-it), and the package of your app needs the line `ffi: Ffi {}` beside its `name`:

```rust
provide { std.sys.Host, std.os.Libc, BooksInMemory, Books.App, hyper_peers.SocketPeers } { hyper.serve(8080)? }
```

A plugin that guards something by the address, such as a rate limit, says so in the spec. The server then refuses to start when nothing tells the address, and the error names the plugin and what to add. A plugin of your own does the same with `s.needs_address_of_caller("my plugin")` in its `spec()`.

## The order of the plugins

The last plugin in `provide` sees a request first. Some orders cannot work, such as a sign-in outside of the sessions that it writes to. The server refuses to start with such an order, and the error names both plugins.

A test can ask for the same, so you know it before you deploy:

```rust
test "the app can start" {
    provide { std.sys.Host, hyper.Unaudited, hyper.store.Memory(1024 * 1024), BooksInMemory, Books.App, hyper.session.Sessions(hyper.session.Config {}) } {
        assert hyper.check_app(hyper.Serve { public: true }).is_empty()
    }
}
```

`hyper.check_app` gives every reason at once: the order, the address of the caller, a store that several children do not share, and fields of `hyper.Serve` that do not fit together. `shelf security` shows them too.

A plugin of your own says its order in `spec()`:

| Call | What it means |
| --- | --- |
| `s.is_here("my.Plugin")` | Names the plugin, so that others can ask for it |
| `s.needs_after("my.Plugin", "hyper.session.Sessions")` | It works only with the other plugin after it in `provide` |
| `s.never_before("my.Plugin", "my.Other")` | The other plugin has no effect before this one |

Say only what is wrong in every app. The guides name the orders that are merely better.

Behind a proxy, one more layer after `SocketPeers` says what to believe:

| Layer | When |
| --- | --- |
| `hyper.TrustedProxies(1)` | One proxy in front of the app appends to `X-Forwarded-For`. Write the number of proxies. |
| `hyper.TrustedHeader("CF-Connecting-IP")` | An edge always overwrites this header, and nobody reaches the app without it. |

A wrong number of proxies lets a caller pick its own address. The socket gives IPv4 addresses only. On a server that speaks TLS itself or listens on a Unix socket, the address stays unknown.

`SocketPeers` turns off `io_uring` for the server, because `io_uring` does not pass the socket through a layer.

## More than one API

`Mount` adds an API to an app, under a prefix:

```rust
provide { std.sys.Host, BooksInMemory, HealthLive, Books.App, Health.Mount("/ops") } { hyper.serve(8080)? }
```

## Test it

`hyper.call` answers a request in memory, through every plugin. [Test an API](testing.md) has the builder, the assertions and the fuzzer.

```rust
test "a missing book is a 404" {
    provide { BooksInMemory, Books.App } { assert hyper.call(.Get, "/v1/books/9").status == 404 }
}
```
