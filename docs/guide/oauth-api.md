---
description: Protect an API with access tokens, and tell clients where to sign in
---

# Take the tokens of an OAuth provider

The plugin `hyper.oauth.resource` takes the access tokens that an OAuth provider issued for your API. It also tells a client where to get one, which MCP clients need.

> **Warning.** Do not protect real accounts with this. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

## Tokens that are JWTs

```rust
provide {
    hyper_awslc.Live, http.Client.Host, BooksInMemory, Books.App,
    hyper.oauth.IssuerKeys(hyper.oauth.Issuer { issuer: "https://id.example" }),
    hyper.oauth.resource.Tokens.Jwt("https://id.example", "https://api.example", false),
    hyper.oauth.resource.Guard(hyper.oauth.resource.Config {
        resource: "https://api.example",
        authorization_servers: ["https://id.example"],
        scopes: ["books:read", "books:write"],
    }),
} { hyper.serve(8080)? }
```

`hyper_awslc.Live` is [the cryptography and the TLS](cryptography.md). It checks a token with `EdDSA`, and one with `RS256` or `ES256` runs on Blood's own code.

The first two values of `Tokens.Jwt` are the issuer and the audience. A token must be an access token of RFC 9068: the type `at+jwt`, the issuer, the audience, a time to expire, `sub`, `client_id`, `iat` and `jti`.

Some providers write the type `JWT` into their access tokens. For them, the third value is `true`. The API then checks only the issuer, the audience, the times and `sub`.

The caller is `sub`. A client that acts for itself has its own id there, and an account can have the same name. So when `sub` is the `client_id`, the caller is `client:` and the id.

`IssuerKeys` takes the address of the issuer only, and reads in its metadata where the keys are. Both are fetched when the first token needs them, and stay in use for a day while the issuer does not answer. A server that is no OpenID provider has its metadata at another path, so set `openid: false` for it. With `Keys.Remote`, you give [the address of the keys](jwt.md#with-the-keys-of-an-issuer) yourself.

## Tokens of any form

`Tokens.Introspect` asks the provider about each token (RFC 7662). A revoked token stops at once, and each request with a token costs one request to the provider.

```rust
hyper.oauth.resource.Tokens.Introspect(hyper.oauth.resource.Introspection {
    endpoint: "https://id.example/introspect",
    issuer: "https://id.example",
    audience: "https://api.example",
    client_id: "my-api",
    client_secret: secret,
})
```

An answer that names no audience is refused. Set `any_audience: true` only when the provider serves nothing but this API.

## Tokens that belong to a key

With DPoP (RFC 9449), a client proves with each request that it holds the key of its token. A stolen token alone is then of no use. Add `Dpop` after `Guard`. It needs a store, because a proof works once:

```rust
hyper.oauth.resource.Tokens.Jwt("https://id.example", "https://api.example", false),
hyper.oauth.resource.Guard(config),
hyper.oauth.resource.Dpop("https://api.example"),
```

The value is the address of the API that clients see. Without `Dpop`, a token that belongs to a key is refused.

## What a request gets

The caller is in `ctx.principal`, with its scopes and claims. A request without a token has no caller, and the routes with `auth` or `scopes` refuse it.

| Case | Answer |
| --- | --- |
| No token, and the route needs a caller | `401` with the address of the metadata |
| A wrong token, on any route | `401` with `error="invalid_token"` |
| A scope is missing | `403` with `error="insufficient_scope"` and the scopes of the route |
| The provider or its keys cannot be reached | `503` |

With another way to sign in beside `Guard`, such as [a password](sign-in.md), the `401` names both. The order of the plugins does not matter for that.

The OpenAPI document names the provider as the way to sign in.

The metadata of RFC 9728 is at `/.well-known/oauth-protected-resource`, followed by the path of `resource`. Every site may read it.

## Limits

- A token that is bound to a TLS certificate is refused.
- The answer of an introspection is not kept.
- A proof is remembered only when its token is good, so a stranger cannot fill the [store](store.md) with proofs. A client with a good token still can, and a full store in memory then forgets old proofs.
