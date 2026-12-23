---
title: Store
description: What plugins keep between requests, and the layer that holds it
---

# Store

A store holds text under a key, for a time. Plugins such as the rate limit and the sessions need one, and your own operations can use it too.

```rust
provide { std.sys.Host, hyper.store.Memory(64 * 1024 * 1024), TodosInMemory, Todos.App } { hyper.serve(8080)? }
```

## Operations

The service is `hyper.store.Store`. Every operation is atomic.

| Operation | What it does |
| --- | --- |
| `get(key)` | The text, or `.None` |
| `set(key, value, ttl_ms)` | Writes the entry |
| `add(key, value, ttl_ms)` | Writes only when the key is absent. Says whether it wrote |
| `swap(key, old, new, ttl_ms)` | Writes only when the entry is still `old`, with `.None` for absent. Says whether it wrote |
| `incr(key, by, ttl_ms)` | Adds to a counter. Gives the count and the milliseconds that it has left |
| `delete(key)` | Says whether there was an entry |

- A `ttl_ms` of `0` keeps the entry until it is deleted. The longest time is 100 years.
- Only the `incr` that creates a counter sets its time. The milliseconds left are `0` for a counter that never expires.
- Put a fixed word in front of each key, such as `cart:$id`. Two plugins with the same key would read each other's entries.

## When the store is down

Each operation can fail with `hyper.store.Unavailable`. It is a failure, so an operation that names it in `fails` answers `503` with the code `store_unavailable`. The reason in `why` is for your log, and the caller never sees it.

`incr` also fails with it when the entry is not a number, or when the count would pass 9,000,000,000,000,000.

## Memory

`hyper.store.Memory(max_bytes)` keeps the entries in the process. They end with the process, and a second process does not see them.

When it is full, it drops the entries that nobody used for the longest time. A caller who can make many new entries can therefore push out the entries of others. An entry that is larger than the whole store is refused.
