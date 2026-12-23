---
title: Rate limit
description: How many requests a caller sends in a window of time
---

# Rate limit

`hyper.rate_limit` counts the requests of each caller in a [store](store.md), and answers `429` with `Retry-After` above the limit.

```rust
provide {
    std.sys.Host
    std.os.Libc
    hyper.store.Memory(64 * 1024 * 1024)
    BooksInMemory
    Books.App
    hyper.rate_limit.Plugin(hyper.rate_limit.Config { limit: 600, window: "1m" })
    hyper_peers.SocketPeers
} { hyper.serve(8080)? }
```

| Field | Default | What it does |
| --- | --- | --- |
| `limit` | `0` | Requests of one caller in one window, over the whole app. `0` limits only the operations that say so |
| `window` | `"1m"` | `10s`, `1m`, `1h` or `1d` |
| `algorithm` | `.Bucket` | How the requests count, see below |
| `open_when_down` | `false` | Lets every request pass while the store is down |

An operation can have a limit of its own, which counts beside the one of the app. Use it for a sign-in:

```rust
@hyper.post(path: "/login")
@hyper.meta(rate_limit: "10/1m", rate_by: "address", auth_endpoint: true)
fn login(form: Login) -> Session
```

With `rate_by: "address"`, the limit counts the address also when the caller is signed in. Without it, a person with many accounts gets the tries of all of them. The key `auth_endpoint` tells [`shelf security`](cli.md#the-security-check) that this operation is a sign-in, and the check then names what is missing.

A limit that is not a limit, such as `10 per minute`, stops the start with `hyper.BadConfig`.

## Who is counted

A known caller is counted by its subject, except by a limit with `rate_by: "address"`. Everybody else is counted by the address from `hyper.client_ip`, and a whole `/64` of IPv6 is one caller.

- Put the plugin before the auth plugin in `provide`. The auth plugin then runs first, and the limit knows the caller.
- Without `hyper_peers.SocketPeers`, or a trusted header, the server does not start, because all callers would share one limit. Behind a proxy, add `hyper.TrustedProxies` or `hyper.TrustedHeader`, else all callers have the address of the proxy.

## Algorithms

- `.Bucket` is the default. The whole limit fits at once, and then one more request each time that `window` divided by `limit` goes by. With `limit: 60` and `window: "1m"`, that is one each second. A refused request does not count.
- `.Window` counts from the first request, and starts over when the window ends. It is simple to explain, but a caller can send the limit at the end of one window and again at the start of the next. A refused request counts, which changes nothing before the window ends.

Each of them is one atomic call to the store.

## Headers

Each counted answer has `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`. The last one is the number of seconds until the whole limit is there again. `Retry-After` says when one more request fits. With two limits they show the one with fewer requests left.

## Good to know

- A bucket lets a caller send the whole limit at once and then go on at the steady rate. In its first window that can add up to twice the limit, but never as two bursts.
- While the store is down, every counted request gets `503`. The limit guards the sign-in and what costs money, so it closes.
- `hyper.store.Memory` counts for one process. Use Redis when several processes answer.
