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
    TodosInMemory
    Todos.App
    hyper.rate_limit.Plugin(hyper.rate_limit.Config { limit: 600, window: "1m" })
    hyper.SocketPeers
} { hyper.serve(8080)? }
```

| Field | Default | What it does |
| --- | --- | --- |
| `limit` | `0` | Requests of one caller in one window, over the whole app. `0` limits only the operations that say so |
| `window` | `"1m"` | `10s`, `1m`, `1h` or `1d` |
| `open_when_down` | `false` | Lets every request pass while the store is down |

An operation can have a limit of its own, which counts beside the one of the app. Use it for a sign-in:

```rust
@hyper.post(path: "/login")
@hyper.meta(rate_limit: "10/1m")
fn login(form: Login) -> Session
```

A limit that is not a limit, such as `10 per minute`, stops the start with `hyper.BadConfig`.

## Who is counted

A known caller is counted by its subject. Everybody else is counted by the address from `hyper.client_ip`, and a whole `/64` of IPv6 is one caller.

- Put the plugin before the auth plugin in `provide`. The auth plugin then runs first, and the limit knows the caller.
- Without `hyper.SocketPeers`, or a trusted header, the server does not start, because all callers would share one limit. Behind a proxy, add `hyper.TrustedProxies` or `hyper.TrustedHeader`, else all callers have the address of the proxy.

## Headers

Each counted answer has `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`, in seconds. With two limits they show the one with fewer requests left.

## Good to know

- A window starts with the first request of a caller and has a fixed length. A caller can send the whole limit at its end and again at the start of the next one, so twice the limit in a short time.
- While the store is down, every counted request gets `503`. The limit guards the sign-in and what costs money, so it closes.
- `hyper.store.Memory` counts for one process. Use Redis when several processes answer.
