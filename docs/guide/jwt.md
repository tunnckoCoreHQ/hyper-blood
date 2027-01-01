---
description: Find the caller from a bearer token, with a shared secret or the keys of an issuer
---

# Sign-in with JWT

The plugin `hyper.jwt.Bearer` reads the token in `Authorization: Bearer`, verifies it, and sets the caller. Your operations then get a `hyper.Principal`.

> **Warning.** Do not protect real accounts with this. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

## With the keys of an issuer

```rust
pub fn main() fails { std.sys.IoError, http.RouteConflict, hyper.jose.Error } {
    let want = hyper.jose.Expect { issuer: .Some("https://id.example"), audience: .Some("shelf") }
    provide {
        std.sys.Host
        hyper_awslc.Live
        http.DnsLookup
        http.ClientFetch(http.ClientFetchConfig {})
        hyper.jose.Keys.Remote(hyper.jose.RemoteKeys { url: "https://id.example/jwks" })
        BooksInMemory
        Books.App
        hyper.jwt.Bearer(hyper.jwt.Options { expect: want })
    } { hyper.serve(8080)? }
}
```

The page [Sign and verify tokens](jose.md) has every field of `Expect`.

`hyper_awslc.Live` is [the cryptography and the TLS](cryptography.md) for the check and for that call. The keys are fetched when the first token needs them. The fields of `RemoteKeys` are:

| Field | Default | Meaning |
| --- | --- | --- |
| `max_age` | `600` | The seconds until the keys are fetched again |
| `cooldown` | `30` | The least seconds between two fetches |
| `retry` | `5` | The seconds to the next try while no fetch has worked yet |
| `max_stale` | `86400` | The seconds that old keys stay in use after `max_age`, when the issuer cannot be reached |
| `timeout_ms` | `3000` | The most milliseconds of one fetch |
| `rsa` | `RS256` | The algorithm of an RSA key that names none |

A token with an unknown `kid` causes a fetch, so a new key of the issuer works at once. The `cooldown` limits this. The URL must use `https`, except on this machine.

When you know the address of the issuer and not the one of its keys, provide `hyper.oauth.IssuerKeys(hyper.oauth.Issuer { issuer: "https://id.example" })` in place of `Keys.Remote`. The page [Take the tokens of an OAuth provider](oauth-api.md) says more.

Do not add `http.Client.Redirects` to this client. Whoever answers the request for the keys can sign in as anyone.

## With a shared secret

```rust
let keys = hyper.jose.KeySet.new()
keys.add(hyper.jose.Key.secret(.HS256, secret)?)
```

Provide `hyper.jose.Keys.Fixed(keys)` in place of the client and `Keys.Remote`. `main` then lists `hyper.jose.Error` in `fails`, because a key that [the cryptography](cryptography.md#without-rsa) does not have stops the start. The secret needs 32 bytes or more for `HS256`.

## Which routes need a token

A route with `auth: true` or `scopes: ".."` needs a caller. The other routes work without a token. A wrong token is refused on every route.

| Request | Status | `WWW-Authenticate` |
| --- | --- | --- |
| No token, and the route needs a caller | `401` | `Bearer realm="api"` |
| A wrong token, with the code `invalid_token` or `token_expired` | `401` | `error="invalid_token"` and a description |
| A scope is missing | `403` | `error="insufficient_scope"` and the scopes of the route |
| The keys cannot be fetched, with the code `auth_unavailable` | `503` | |

The option `realm` sets the name in the header. A `Bearer` with nothing behind it counts as no token.

The outputs, such as the OpenAPI document, name the scheme `jwt` and these failures.

## The caller

The principal has the `sub` of the token as `subject`, and `jwt` as `scheme`. Its `claims` is the JSON that was signed. A token without a `sub` is refused.

The scopes come from the claim `scope`, and from `scp`, which some issuers use. To refuse a caller who is gone from your database, write a layer of `hyper.App` inside of `Bearer` that looks at `c.principal`.

## Limits

- A token that belongs to a key, with the claim `cnf`, is refused. [The plugin for APIs](oauth-api.md) can check the proof of that key.
- The request that starts a fetch of the keys waits for it, and holds its worker. With `hyper.serve` or `workers: 0`, all the others wait too.
- The token comes from the header only, and not from a cookie or the query.
