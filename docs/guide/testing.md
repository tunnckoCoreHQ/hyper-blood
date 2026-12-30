---
description: Requests in memory, assertions, a check against the spec, and a fuzzer
---

# Test an API

The namespace `hyper.testing` sends requests to an app in memory, through every plugin, and checks the replies. It opens no socket.

```rust
test "a new book can be read back" {
    provide { BooksInMemory, Books.App } {
        hyper.testing.post("/books").json(NewBook { title: "Dune" }).send().expect_status(201)

        let r = hyper.testing.get("/books/1").send()
        r.expect_status(200)
        r.expect_json(r#"{"title":"Dune"}"#)

        hyper.testing.get("/books/9").send().expect_problem(404, "book_missing")
    }
}
```

A plugin and a store write to standard error when they refuse their config, so they need `std.sys.Stdio`. `std.sys.Host` has it. A test that provides single services, such as `std.sys.Clock.Test`, adds `std.sys.Stdio.Null`, or `std.sys.Stdio.Capture` to read [the reason](server.md#when-the-start-fails).

## Requests

`get`, `post`, `put`, `patch` and `delete` start a request, and `request(method, path)` takes any method. These add to it, and `send` answers it:

| Call | What it adds |
| --- | --- |
| `.query(key, value)` | A query pair, escaped. A key may come many times. |
| `.header(name, value)` | A header |
| `.bearer(token)` | `Authorization: Bearer <token>` |
| `.cookie(name, value)` | A cookie |
| `.json(value)` | A JSON body from any type with a JSON codec |
| `.form(key, value)` | A field of a form body |
| `.text(media, body)` | Any other body |
| `.as_caller(subject, scopes)` | A caller, as if an auth plugin had found it |

## Replies

A reply has `status()`, `header(name)`, `headers(name)` for a header that comes more than once, `text()` and `json<T>()`. A failed check ends the test and prints the request and the reply.

| Check | It passes when |
| --- | --- |
| `expect_status(200)` | The status is the same |
| `expect_header(name, value)` | The header has this value |
| `expect_text(text)` | The body is this text |
| `expect_json(part)` | The JSON body holds every key and item of `part`. It may hold more, so `[]` fits every list |
| `expect_problem(404, "book_missing")` | The reply is a problem with this status and code |
| `expect_issue("body.title", "too_short")` | The reply is `400 validation_failed` with this issue |

## Callers

A test of an operation needs no password. `as_caller` names the caller of one request:

```rust
provide { BooksInMemory, Books.App } {
    hyper.testing.delete("/books/1").as_caller("ada", "books:write").send().expect_status(204)
}
```

## Visitors

A `hyper.testing.Visitor` is one browser or program that sends many requests. It keeps the cookies of each reply, and sends the CSRF token as a page of your site would:

```rust
test "ada signs in and stays signed in" {
    provide { std.sys.Host, hyper.Unaudited, hyper.store.Memory(1024 * 1024), SiteLive, Site.App, hyper.session.Sessions(hyper.session.Config {}) } {
        let ada = hyper.testing.Visitor {}
        ada.send(hyper.testing.post("/login").form("name", "ada").form("password", "correct horse")).expect_status(303)
        ada.send(hyper.testing.get("/me")).expect_text("ada")

        let thief = ada.clone()
        ada.send(hyper.testing.post("/logout")).expect_status(204)
        thief.send(hyper.testing.get("/me")).expect_status(401)
    }
}
```

| Field | What it does |
| --- | --- |
| `caller` | Who calls, as if an auth plugin had found it. `hyper.testing.known("ada", "books:write")` makes such a visitor |
| `peer` | The address of the socket, for a rate limit or an IP filter |
| `headers` | Header lines of each request, such as `"Authorization: Bearer t\r\n"` |
| `cookies` | The cookies that it holds |
| `csrf` | The cookie with the CSRF token. `""` sends no token, as a page of another site does |

What a request says by itself wins over its visitor. Two visitors share nothing, so a test can have as many as it wants.

[`examples/sign_in`](https://github.com/tunnckoCoreHQ/hyper-blood/blob/master/examples/sign_in/main_tests.blood) has a whole test of a sign-in.

## Answers that stay open

`hyper.testing.Sockets` opens [WebSockets](sockets.md#test-it) and `hyper.testing.Streams` opens [event streams](live.md#test-it), without a server. A test says what a caller sends, and looks at what each one got.

## A store that is down

`hyper.testing.StoreSwitch` goes right after a store. It turns the store off and on, so a test sees what your app answers then:

```rust
test "without the store nobody passes the rate limit" {
    provide {
        std.sys.Host, hyper.store.Memory(1024 * 1024), hyper.testing.StoreSwitch,
        BooksInMemory, Books.App, hyper.rate_limit.Plugin(hyper.rate_limit.Config { limit: 5 }),
    } {
        hyper.testing.store_down()?
        hyper.testing.get("/books/1").send().expect_problem(503, "store_unavailable")
        hyper.testing.store_up()?
        hyper.testing.get("/books/1").send().expect_problem(404, "book_missing")
    }
}
```

`store_down("session:")` turns off only the keys that start with this text. An operation can call it too, for a store that dies while the operation runs.

## Check each reply against the spec

`hyper.testing.SpecCheck` reads every reply of the API. A reply with a status, a body or a failure that the spec does not have becomes `500` with the code `spec_broken`, and the detail names what is wrong. Put it right after the API, because a plugin may add statuses of its own.

```rust
provide { BooksInMemory, Books.App, hyper.testing.SpecCheck } {
    hyper.testing.get("/books/1").send().expect_status(200)
}
```

## Fuzz it

`hyper.testing.fuzz` needs only the app. It makes valid input, input with one broken rule, known attacks, and hostile headers for every operation. The headers are the ones that the plugins read, so put your plugins around the app too.

```rust
test "the API keeps its spec" (seed: u64) {
    provide { BooksInMemory, Books.App } { hyper.testing.fuzz(seed).expect_clean() }
}
```

A test with `(seed: u64)` runs with eight seeds, and `blood test --seeds 500` runs more. The report has a finding for each of these:

- a `5xx` that the operation does not declare, also when only a header is wrong
- a reply that is not in the spec
- valid input that is refused, and broken input that is accepted
- an operation with `auth` that answers without credentials
- an operation that no request got into, because every one got `401` or `403`

A trap ends the test by itself, because no code can catch it.

Each operation gets a caller with the scopes that it asks for, so an API with `auth` needs no setup. When a plugin has to find the caller by itself, give `FuzzOptions` a visitor in `who`. A webhook needs a signature that nobody here can make, so put it into `skip`.

`FuzzOptions` also has `runs` for each operation, `skip` for operation ids, and `allow` for statuses that a plugin adds, such as `429`. The fuzzer calls your operations for real, so give it an app over a store in memory.

It cannot make a text for a `pattern`, for a `format` that is not checked, or for a rule that is a function (`valid`). Give a field with a `pattern` an `example`, and it uses that. Else it does not report that such input is refused.
