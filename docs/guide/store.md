---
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
- `is_shared()` says whether other processes see the same entries. A layer of your own that keeps them in a file or a server answers `true`. A server with [several children](server.md#more-than-one-child) needs that.
- Only the `incr` that creates a counter sets its time. The milliseconds left are `0` for a counter that never expires.
- Put a fixed word in front of each key, such as `cart:$id`. Two plugins with the same key would read each other's entries.

## Keep your own data in it

The bookshelf keeps its books in memory. This layer keeps them in the store. The routes, the commands and the MCP tools stay the same:

```rust
@derive(hyper.Api)
pub shareable service Library {
    /// Adds a book.
    @hyper.post(path: "/books", status: 201, tool: true)
    fn add(book: NewBook) -> Book fails { hyper.store.Unavailable }
}

pub layer LibraryInStore: Library needs { hyper.store.Store } {
    fn add(book: NewBook) -> Book fails { hyper.store.Unavailable } {
        let (id, _) = hyper.store.Store.incr("books", 1, 0)?
        let made = Book { id, title: book.title.clone() }
        hyper.store.Store.set("book:$id", std.json.encode(made), 0)?
        made
    }
}
```

- `incr` gives every request its own number. With "read the list, then add one", two requests at once could get the same number.
- A file or a server can fail, so the operation names `hyper.store.Unavailable`. The OpenAPI document and the typed clients then have a `503` too. When you expect to leave memory later, name it from the start.
- `hyper_sqlite.Store("shelf.db")` in `provide` makes it a file, and `hyper_redis.Store(url)` a Redis server. A test uses `hyper.store.Memory(1024 * 1024)`.

[`examples/shelf_file`](https://github.com/tunnckoCoreHQ/hyper-blood/blob/master/examples/shelf_file/main.blood) is the whole bookshelf in a SQLite file, with tests:

```sh
blood run shelf_file.main -- serve
blood run shelf_file.main -- books add --title Dune
```

Stop the server and start it again, and the book is still there.

The store finds an entry by its key only. For a search or a sort, use a database such as Blood's `bsqlite` in your layer.

## Change an entry

Two requests that both read a list, add to it and write it back lose one of the two. `hyper.store.change` does all three in one step:

```rust
fn tag(id: u64, name: str) -> Vec<str> needs { hyper.store.Store } fails { hyper.store.Unavailable } {
    hyper.store.change<Vec<str>, Vec<str>>("tags:$id", 0, { mut tags =>
        let all = tags.clone() ?? []
        all.push(name.clone())
        tags = .Some(all.clone())
        all
    })?
}
```

- The value is any type with a JSON codec. `.None` is an absent entry, and leaving `.None` deletes it.
- When another request wrote first, the step runs again on what that one wrote. So it only changes its value. Send the mail after `change`, not in it.
- A step that fails writes nothing, and its failure comes out of `change`.
- The second argument is the time to live, which every write starts again.
- An entry that is something else is `Unavailable`, and stays as it is.

## A secret that works once

An invitation, a reset link and a sign-in on its way have the same rules: nobody can guess the secret, the store does not know it, and it works once.

```rust
fn join(code: str, email: str) -> str needs { hyper.store.Store } fails { hyper.store.Unavailable } {
    let invited = hyper.store.take<str>("invite", code, { to => to == email })?
    if invited is .Some(_) { "Welcome" } else { "This invitation is over." }
}
```

- `hyper.store.issue("invite", email, 86_400_000)` keeps a value for a day and gives the secret for it, 43 characters that fit in a URL.
- `take` runs your check, and then takes the value. Of many requests at once, one gets it. When the check refuses, the ticket stays for its owner.
- `look` reads the value and leaves it.
- `take` and `look` give `.None` for a ticket that is unknown, over or taken. Do not tell the caller which one it was.
- The first argument is the word that starts the key. See [Memory](#memory) for what it does when the store is full.

## Work that runs once

A user clicks twice, or two processes start the same report. `hyper.store.lock(key, hold_ms)` gives the lock to one of them:

```rust
pub layer ReportsInStore: Reports needs { hyper.store.Store, std.sys.Random } {
    fn report(day: str) -> str fails { hyper.store.Unavailable } {
        let held = hyper.store.lock("report:$day", 300_000) catch {
            hyper.store.Unavailable { why } => fail hyper.store.Unavailable { why: why.clone() },
            hyper.store.Taken { kept, .. } => return kept ?? "Another request makes the report.",
        }
        let made = "The report of $day"
        held.finish(made, 86_400_000)
        made
    }
}
```

- `Taken` says that another run has the lock. Its `kept` is what that run left, or `.None` while it still runs.
- End the lock in one of three ways. The compiler refuses a path that forgets it.
  - `finish(text, keep_ms)` leaves a result for the others.
  - `release()` lets the next run start at once, for work that failed.
  - `leave()` keeps the lock until its time is over.
- Set `hold_ms` longer than the slowest run. A run that takes longer, or whose process dies, loses the lock, and then the next one starts.
- The end of a lock never fails. When the store dies while the work runs, the lock stays until its time is over.
- A third argument is a note for the others, such as a hash of what the run works on. They find it in `Taken.note`.

## When the store is down

Each operation can fail with `hyper.store.Unavailable`. It is a failure, so an operation that names it in `fails` answers `503` with the code `store_unavailable`. The reason in `why` is for your log, and the caller never sees it.

A plugin that cannot work without the store answers with the same `503`, and adds `Retry-After: 1`.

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

`hyper_redis.Store("redis://:password@host:6379/0")` is in [a package of its own](install.md#the-packages-beside-it). It keeps the entries in Redis, for any number of machines. It needs [a layer for TLS](cryptography.md) before it, `hyper_awslc.Live`. An app that speaks plain `redis://` only, and uses no other cryptography, can take `tls.Disabled`.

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
