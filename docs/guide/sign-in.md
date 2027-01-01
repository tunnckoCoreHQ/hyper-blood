---
description: Callers with an API key or with Basic authentication
---

# API keys and passwords

Each of these plugins finds the caller of a request. A request without a credential goes on with no caller, so a public operation stays public and `auth: true` answers `401`. A credential that is present and wrong gets `401` everywhere.

Do not use this in production. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

For people in a browser, use [sessions](sessions.md), best with [passkeys](passkeys.md).

## API keys

```rust
pub fn main() needs { std.sys.Host } fails { std.sys.IoError, http.RouteConflict, hyper.BadConfig } {
    let secret = std.sys.Env.var("CI_KEY") ?? ""
    let ci = hyper.api_key.Key.of("ci", secret, ["books:read"])?
    provide {
        BooksInMemory, Books.App,
        hyper.api_key.Static([ci]), hyper.api_key.Auth(hyper.api_key.Config { prefix: "sk_" }),
    } { hyper.serve(8080)? }
}
```

The key comes in `X-API-Key` or in `Authorization: Bearer`. It never comes from the query, because addresses end up in logs.

| Field of `Config` | Default | What it is |
| --- | --- | --- |
| `prefix` | none | What each key starts with. A bearer token without it is left to the next plugin |
| `header` | `X-API-Key` | The header of the key |
| `bearer` | `true` | Whether `Authorization: Bearer` may hold the key |
| `realm` | `api` | The name in the challenge |

- `hyper.api_key.issue("sk_")` makes a key with 256 random bits and its hash. Show the key once, and store the hash.
- `Key.of` refuses a key shorter than 32 bytes, so the app does not start with it.
- For keys in a database, write a layer of `hyper.api_key.Keys`. Its function `find` gets the hash of the key and never the key.

There is no limit on wrong keys, because nobody can guess 256 bits.

## Basic authentication

```rust
pub fn main() needs { std.sys.Host } fails { std.sys.IoError, http.RouteConflict, hyper.BadConfig, hyper.store.Unavailable } {
    let password = std.sys.Env.var("BOSS_PASSWORD") ?? ""
    let boss = hyper.basic.User.of("boss", password, ["staff"])?
    provide {
        hyper.store.Memory(1024 * 1024), SiteLive, Site.App,
        hyper.basic.Static([boss]), hyper.basic.Auth(hyper.basic.Config { realm: "Staff" }),
    } { hyper.serve(8080)? }
}
```

- `User.of` refuses a password shorter than 12 bytes, and keeps only its hash.
- After 10 wrong passwords in a minute for one name from one address, that address gets `429` with `Retry-After` for that name until the minute ends, also with the right password. An address with 50 wrong passwords over all names gets `429` for every name. `max_failures`, `max_failures_per_ip` and `window_ms` change this.
- The name and the address count together, because a limit by name alone lets a stranger lock out anybody whose name is known. The price is that somebody with many addresses gets more tries, so use long passwords.
- The address is [`hyper.client_ip`](api.md#the-address-of-the-caller), so add `hyper_peers.SocketPeers`, and behind a proxy `hyper.TrustedProxies` too. Without `SocketPeers`, only the name counts, and a stranger can lock it. Behind a proxy without `TrustedProxies`, every caller has the address of the proxy and shares its limits.
- An unsafe request from another site gets `403`, because a browser sends the password on its own. `trusted_origins` lets an origin in.
- When the store is down, a request with a password gets `503`.
- For users in a database, write a layer of `hyper.basic.Users`, and compare as the next section says.

## Passwords in a database

`hyper.password` makes and checks hashes with Argon2id, and needs [a layer for the cryptography](cryptography.md):

```rust
let stored = hyper.password.hash(password)?
let same = hyper.password.matches(password, stored)
```

- The hash is text in the usual form, `$argon2id$v=19$m=19456,t=2,p=1$...`, which other languages read too.
- For a name that does not exist, call `matches(password, "")`. It is `false` after the same time, so nobody learns which names exist.
- `hash` fails with `hyper.password.NoMemory` when the computer has no memory for it, and with `std.os.Errno` without random numbers.
- One call takes about 20 milliseconds and 19 MiB of memory. Call it on [a worker](server.md#slow-operations), and limit the tries, because each one costs that much.
- `User.of` of the section above does not need it. Its password comes from your configuration when the app starts, and its hash is never stored.
