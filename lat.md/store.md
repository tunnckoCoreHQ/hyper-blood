# Store

One service holds what plugins keep between requests. It is in [[pkg/hyper/store/store.blood]], and each layer passes the same tests in [[pkg/hyper/store/store_tests.blood]].

## Why these operations

A plugin that reads and then writes loses updates when two requests run at the same time. So the store has `add`, `swap` and `incr`, which each layer does in one step.

Three modules stand on them, so no plugin writes such a loop, such a lock or such a check of its own: `change`, the ticket and [[store#The lock|the lock]].

[[pkg/hyper/store/ticket.blood]] keeps a value under a secret that works once. The check is an argument that nobody can leave out, because it has to run before the ticket is gone. Else a stranger could use up the ticket of another. The code of a device, a pushed request, a consent page and a sign-in on its way are tickets.

[[pkg/hyper/store/change.blood]] is the loop around `swap`: it reads, changes and writes back, until nobody was in between. The sessions and the consents use it. A code or a refresh token of a grant does not, because there a second writer is a thief, and a new try would hide that.

The error has one type. A plugin has one decision to make, open or closed, and the reason does not change it.

### Failed tries have no module

Basic auth and the clients of the provider read the count, check the password, and count a failure after it. So the guesses that run at the same moment all get their check, and the limit is the number in the settings plus those.

A count before the check would be exact. But a browser sends the password with each request, and a page that loads eleven files at once would lock its reader out. The code of a device is typed by hand, so there the count comes first.

## The lock

Work that must not run twice at the same time takes a lock of [[pkg/hyper/store/lock.blood]]. The idempotency, the webhooks, cron, the refresh of a token and the refresh of the cache use it.

- The lock is a linear value, so the compiler finds the path that forgets to end it. A closure around the work was the other design. It cannot answer from inside, and cron and the cache keep no result.
- The end of a lock has no error. The work ran, so its answer counts more than a failed write: a webhook that answered `503` then ran twice.
- An entry holds a random run id, so a run that took too long never ends the lock of the next one.
- A released lock is an empty entry for a millisecond, because a store has no "delete when it is still this". Every run reads it as free.
- An entry that is no lock is `Unavailable`. So the entries of an older format refuse, and a payment does not run again after an update.

The circuit breaker does not use it. Its trial is one of four entries that `trip` and `reset` clear together, and with a dead store it lets the call run, where a lock refuses.

## The memory layer

[[pkg/hyper/store/memory.blood]] is `pkg/cache` behind a lock. Its keys carry a hash with a random key, because the maps of Blood have no seed and a caller could pick keys that collide.

It is bounded, so it drops entries when it is full. With one list for all keys, a stranger could sign everybody out with a flood of rate limit keys. So each kind of key has a list, and the one that holds the most bytes gives up its oldest entry.

It compares bytes and not the number of entries. A few kept answers of a megabyte can fill the store, and then the many small sessions would count as the largest kind.

## The meter is in every layer

A rate limit without a burst has to read, drain and fill in one step. `meter` is that step, and a loop of `get` and `swap` would need several calls under load.

It counts in whole numbers, so no request is lost to rounding, and Redis uses its own clock for all machines.

## The SQLite layer

[[pkg/hyper_sqlite/sqlite.blood]] uses `pkg/bsqlite` and one connection behind a lock. The layer `sql.sqlite` has a pool, but its service `sql.Db` is not `shareable`, and a store must be.

Each write is a transaction that takes the write lock before it reads, so two processes never read the same count. A connection that a fault left broken or inside a transaction is closed, and the next call opens another.

### Why the example is not on BloodDB

The example `examples/shelf_file` shows the state of an app in a file. BloodDB, a file with branches and merges, was tried for it at the commit `93e08c5`, with Blood 0.0.19 and 0.0.21 on Linux.

- The program builds, and its own tests pass: 17 in Blood, 73 in Python, and 3 runs of its conformance check. It needs `.Env`, `.Fs`, `.Random` and `.Stdio`.
- As a dependency it stops `blood check`, because its `main` provides `std.sys.Host` without asking for it. A package that is fetched may not do that.
- Branches, diff and merge are `priv`, and they print their result to standard output. The public functions are those of its older format, which has a history for each key and no branches.
- Its file lock does not wait. Of 40 writes from 8 processes at once, 38 failed.

## The Redis layer

[[pkg/hyper_redis/redis.blood]] does `swap` and `incr` in Lua, because Redis runs a script in one step. The largest count is below 2^53, the last integer that Lua holds exactly, and every layer has the same limit.

It never sends a command twice. A lost answer does not say whether the command ran, and a second `incr` or `swap` would give a wrong result. A connection that waited for more than a second is tested with a `PING` first.

## The plugins on it

The rate limit and the idempotency each decide what a dead store means. Both close, because one guards the sign-in and the other guards against paying twice.

Every plugin that closes answers with `hyper.store.down()`, so a caller learns in one way that it can try again.

- [[pkg/hyper/rate_limit/rate_limit.blood]] fills a bucket with one `meter`, or counts in a fixed window with one `incr`. The bucket is the default, because it has no burst at the end of a window for the same cost.
- [[pkg/hyper/idempotency/idempotency.blood]] gives the lock a hash of the request as its note, so the same key with another body is refused also while the first request runs.
- An auth plugin on the inside names the caller too late for the key. The idempotency plugin sees that and keeps nothing, so no caller gets the answer of another.
- [[pkg/hyper/cache/cache.blood]] and [[pkg/hyper/circuit/circuit.blood]] open when the store is down, because they save work and guard nothing.

### The cache refreshes in a request

Hyper refreshes an old answer after it has answered. The server of `pkg/http` has no work after an answer, so the request that finds the old answer makes the new one and waits.

The lock picks that request. After a failure it stays, so the next try comes only when its time is over.

### Purge changes a version

A store cannot list its keys, so `purge` cannot delete by tag. Each tag has a random version instead, and an answer counts only with the versions that were there before its operation ran.

A tag that the store dropped gets a new random version, never an old one, so an answer from before a purge cannot come back.

### Each layer says whether it is shared

A server with several children needs a store that all of them see. `Store.is_shared` answers that, and a layer that says nothing is not shared. So a new layer cannot make a rate limit count wrongly in silence.

Each plugin that would then count or remember wrongly notes its name in `Spec.own_memory`, and the start refuses it. The cache and the circuit breaker do not, because a store for each child only makes them less good.

### Cron claims each tick

Each process computes the same ticks, and [[pkg/hyper_cron/cron.blood]] claims a tick with `add` on its time. So no process is the leader, and a process that dies takes no job with it.

The lock says that a run goes on, because a run can be longer than the time between two ticks. Without the store no job runs: a job that is left out has a next tick, and a job that ran everywhere cannot be taken back.
