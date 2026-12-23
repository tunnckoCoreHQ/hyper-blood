---
title: Define an API
description: Operations, parameters, schemas, failures and plugins
---

# Define an API

An API is a service with a route on each operation. A layer answers the operations, and `Todos.App` serves them.

```rust
@derive(hyper.Api)
@hyper.api(prefix: "/v1", title: "Todos", version: "1.0.0")
pub service Todos {
    /// One todo.
    @hyper.get(path: "/todos/{id}")
    @hyper.docs(id: "The id of the todo.")
    fn get(id: u64) -> Todo fails { TodoError }
}

pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, TodosInMemory, Todos.App } { hyper.serve(8080)? }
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

`Option<T>` makes a parameter optional, and `Vec<T>` takes it many times. These types need no attribute: `hyper.Ctx`, `hyper.Principal`, `Option<hyper.Principal>` and `http.Request`.

## Schemas

`@derive(hyper.Schema)` on a struct or an enum writes its JSON codec, its description and its checks.

```rust
@derive(hyper.Schema)
@hyper.Schema(rename_all: "camelCase")
pub struct NewTodo {
    /// What to do.
    @hyper.Schema(min_len: 1, max_len: 200) pub title: str,
    @hyper.Schema(min: 1, max: 5) pub priority: u8 = 3,
    @hyper.Schema(format: "email") pub owner: Option<str>,
}
```

The rules are `min`, `max`, `min_len`, `max_len`, `pattern` and `format`. The formats `email`, `uuid`, `uri`, `date`, `date-time`, `ipv4` and `hostname` are checked. A refined type, such as `type Port = u16 where 1 <= self && self <= 65535`, works for a field and for a parameter.

Input that breaks a rule gets `400` with the code `validation_failed`, and each issue names its place:

```json
{
  "title": "Bad Request",
  "status": 400,
  "code": "validation_failed",
  "issues": [{ "path": "body.title", "code": "too_short", "message": "must have at least 1 characters" }]
}
```

## Failures

An error that an operation may answer with derives `hyper.Failure`. The doc comment is the message. The fields of the error never reach the caller.

```rust
@derive(hyper.Failure)
pub enum TodoError {
    /// There is no todo with this id.
    @hyper.Failure(status: 404) TodoMissing { id: u64 },
}
```

## Access

`auth: true` on a route, or on `@hyper.api(..)` for all of them, needs a known caller. `scopes: "todos:read todos:write"` needs a caller with every scope. Without an auth plugin such a route answers `401`, so a plugin that you forget never opens a route.

## Plugins

A plugin is a layer that wraps the app. The first one in `provide` is the closest to the API:

```rust
layer Timing: hyper.App needs { hyper.App } {
    fn spec() -> hyper.Spec { hyper.App.spec() }
    fn routes(mut b: http.RouterBuilder) fails { http.RouteConflict } { hyper.App.routes(mut b)? }
    fn handle(mut c: hyper.Ctx) -> http.Response {
        c.set_header("X-Served-By", "todos")
        hyper.App.handle(mut c)
    }
}
```

A plugin reads free keys of an operation, such as `@hyper.meta(cache: 60)`, with `Endpoint.meta_of`.

## More than one API

`Mount` adds an API to an app, under a prefix:

```rust
provide { std.sys.Host, TodosInMemory, HealthLive, Todos.App, Health.Mount("/ops") } { hyper.serve(8080)? }
```

## Test it

`hyper.call` answers a request in memory, through every plugin:

```rust
test "a missing todo is a 404" {
    provide { TodosInMemory, Todos.App } { assert hyper.call(.Get, "/v1/todos/9").status == 404 }
}
```
