# Store

One service holds what plugins keep between requests. It is in [[pkg/hyper/store/store.blood]], and each layer passes the same tests in [[pkg/hyper/store/store_tests.blood]].

## Why these operations

A plugin that reads and then writes loses updates when two requests run at the same time. So the store has `add`, `swap` and `incr`, which each layer does in one step, and no plugin needs a lock of its own.

The error has one type. A plugin has one decision to make, open or closed, and the reason does not change it.

## The memory layer

[[pkg/hyper/store/memory.blood]] is `pkg/cache` behind a lock. Its keys carry a hash with a random key, because the maps of Blood have no seed and a caller could pick keys that collide.

It is bounded, so it drops entries when it is full. An entry that guards something can go that way, and the user page says so.

## The SQLite layer

[[pkg/hyper/store/sqlite.blood]] uses `pkg/bsqlite` and one connection behind a lock. The layer `sql.sqlite` has a pool, but its service `sql.Db` is not `shareable`, and a store must be.

Each write is a transaction that takes the write lock before it reads, so two processes never read the same count. A connection that a fault left broken or inside a transaction is closed, and the next call opens another.

## The Redis layer

[[pkg/hyper/store/redis.blood]] does `swap` and `incr` in Lua, because Redis runs a script in one step. The largest count is below 2^53, the last integer that Lua holds exactly, and every layer has the same limit.

It never sends a command twice. A lost answer does not say whether the command ran, and a second `incr` or `swap` would give a wrong result. A connection that waited for more than a second is tested with a `PING` first.

## The plugins on it

The rate limit and the idempotency each decide what a dead store means. Both close, because one guards the sign-in and the other guards against paying twice.

- [[pkg/hyper/rate_limit/rate_limit.blood]] counts in a fixed window with one `incr`. It has no other algorithm: Hyper has none, and one call is one step in every layer.
- [[pkg/hyper/idempotency/idempotency.blood]] keeps the lock and the answer in one entry, and `swap` turns the first into the second. With two entries, a retry could arrive between them.
- An auth plugin on the inside names the caller too late for the key. The idempotency plugin sees that and keeps nothing, so no caller gets the answer of another.
