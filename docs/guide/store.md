---
title: Store
description: What plugins keep between requests, and the layer that holds it
---

# Store

A store holds text under a key, for a time. Plugins such as the rate limit and the sessions need one, and your own operations can use it too.

```rust
provide { std.sys.Host, hyper.store.Memory(64 * 1024 * 1024), BooksInMemory, Books.App } { hyper.serve(8080)? }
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
| `meter(key, limit, window_ms)` | Asks for one call of at most `limit` in `window_ms`. Says whether it fits, how many more do, and how long to wait |
| `delete(key)` | Says whether there was an entry |

- A `ttl_ms` of `0` keeps the entry until it is deleted. The longest time is 100 years.
- Only the `incr` that creates a counter sets its time. The milliseconds left are `0` for a counter that never expires.
- Put a fixed word in front of each key, such as `cart:$id`. Two plugins with the same key would read each other's entries.

## When the store is down

Each operation can fail with `hyper.store.Unavailable`. It is a failure, so an operation that names it in `fails` answers `503` with the code `store_unavailable`. The reason in `why` is for your log, and the caller never sees it.

`incr` also fails with it when the entry is not a number, or when the count would pass 9,000,000,000,000,000.

## Memory

`hyper.store.Memory(max_bytes)` keeps the entries in the process. They end with the process, and a second process does not see them.

The word before the first `:` of a key is its kind, such as `session` in `session:42`. When the store is full, the kind that holds the most bytes gives up the entries that nobody used for the longest time.

So a flood of rate limit keys pushes out rate limit keys, and the sessions stay. This holds for a kind that uses less than its share: `max_bytes` divided by the number of kinds. A caller who can make many entries of one kind still pushes out others of that kind. Keys without a `:` are one kind together.

An entry that is larger than the whole store is refused.

## SQLite

`hyper_sqlite.Store("app.db")` is in [a package of its own](install.md#the-packages-beside-it). It keeps the entries in the table `hyper_store` of a SQLite file, and makes both when they are missing. They are there after a restart, and other processes on the machine can share the file.

- A call waits up to 2 seconds for another process that writes, and then fails with `Unavailable`.
- A power cut can lose the last writes. A crash of the process does not.
- Expired rows are deleted once in 256 writes. Nothing else limits the size of the file.

## Redis

`hyper_redis.Store("redis://:password@host:6379/0")` is in [a package of its own](install.md#the-packages-beside-it). It keeps the entries in Redis, for any number of machines. Use `rediss://` for TLS. Blood's TLS is unaudited.

- A call waits 2 seconds at most. Set `connect_timeout_ms`, `read_timeout_ms` and `write_timeout_ms` in the URL for another time.
- A call that gets no answer fails and is not sent again, because it may have run. The next call opens a new connection.
- The keys go to the server as they are, so give the app a database number of its own.
- It needs Redis 5 or newer.
- With a `maxmemory-policy` other than `noeviction`, Redis also drops entries when it is full.

The app does not start when the file or the server cannot be opened.

## Keys and times for your own plugin

- `hyper.store.key("cart", [c.path(), id])` makes a key from parts of any length and content. Two lists of parts never give the same key.
- `hyper.store.duration_ms("5m")` reads a time, or gives `.None`.
- `hyper.store.caller(c)` is one short text for each caller: a hash of the subject, else of the credentials in the request, else `""`.
