---
title: Cache
description: Answers from the store instead of from the operation
---

# Cache

`hyper.cache` keeps the answer of an operation in a [store](store.md), and gives it to the same caller for the same URL.

```rust
@hyper.get(path: "/todos")
@hyper.meta(cache: "60s", cache_stale: "5m", cache_tags: "todos")
fn list(page: Option<u32>) -> Vec<Todo>
```

```rust
provide {
    std.sys.Host
    hyper.store.Memory(64 * 1024 * 1024)
    TodosInMemory
    Todos.App
    hyper.cache.Plugin(hyper.cache.Config {})
} { hyper.serve(8080)? }
```

| Key of `@hyper.meta` | What it does |
| --- | --- |
| `cache` | How long an answer is fresh. A bare number is seconds. Only for `GET` |
| `cache_stale` | How long after that an old answer is still good, while one request makes a new one |
| `cache_tags` | Names for `purge`, with commas |

Without `cache`, an operation is never cached.

## Who gets it

The key holds the caller with its scopes and claims, the host, the path, the query, and each header that the definition of the operation reads. Without an auth plugin, the credentials in the request take the place of the caller. So nobody gets the answer of another.

- Put the plugin before the auth plugin in `provide`. The auth plugin then runs first. In the other order the cache stays empty.
- An operation that reads another request header by itself must name it in `Vary`. The cache then keeps an answer for each value.

These answers are not kept: a status other than `2xx`, `206`, one with `Set-Cookie`, one with `Vary: *`, an event stream, one with `private`, `no-store` or `no-cache` in `Cache-Control`, and one larger than `max_bytes` (1 MiB). A request with `Range` skips the cache.

## Old answers

When an answer is older than `cache`, the next request runs the operation and waits for it. The other requests get the old answer meanwhile, for `refresh` (30 seconds) at most. When the operation answers with `500` or more, everybody gets the old answer until `cache_stale` ends.

## Purge

```rust
fn add(todo: NewTodo) -> Todo needs { Db, hyper.store.Store, std.sys.Random } fails { hyper.store.Unavailable } {
    let made = Db.insert(todo)
    hyper.cache.purge("todos")?
    made
}
```

`purge` drops every answer with the tag, for all callers, also one that an operation makes at that moment.

## Headers

`X-Cache` is `hit`, `stale` or `miss`, and `Age` is in seconds. An answer without a `Cache-Control` gets `private` and the times of the operation, so a browser keeps it too, and `purge` does not reach a browser. Set `Cache-Control` in the operation to say otherwise.

## When the store is down

Every request runs its operation. The cache saves work and guards nothing, so it opens. Only `purge` fails, because old answers would come back.
