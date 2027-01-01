---
description: Sign people in with Google, GitHub, Microsoft, Apple or any OpenID provider
---

# Sign in with a provider

The plugin `hyper.oauth.client` signs people in at a provider of OpenID Connect or OAuth 2.1, and starts a session.

> **Warning.** Do not protect real accounts with this. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

```rust
let google = hyper.oauth.client.google(client_id, client_secret, "https://app.example.com/auth/google/callback")
provide {
    hyper_awslc.Live, http.Client.Host, std.Log.Null, hyper.store.Memory(64 * 1024 * 1024), BooksInMemory, Books.App,
    hyper.oauth.client.Accounts.Direct,
    hyper.oauth.client.Login(google),
    hyper.session.Sessions(hyper.session.Config {}),
} { hyper.serve(8080)? }
```

`hyper_awslc.Live` is [the cryptography and the TLS](cryptography.md) for the calls to the provider. `Login` comes after the API and before `Sessions`. For more than one provider, write one `Login` for each.

| Route | What it does |
| --- | --- |
| `GET /auth/google/login?return_to=/books` | Sends the person to the provider. They come back to the path in `return_to`. |
| `GET /auth/google/callback` | Takes the answer of the provider and starts the session. It is the path of `redirect_uri`. |
| `POST /auth/google/logout` | Ends the session here and at the provider. It needs the CSRF token of the session. |
| `POST /auth/google/backchannel` | Takes the logout tokens of the provider, with `backchannel_logout: true`. |

After the sign-in, `ctx.principal` is the person, as with every session.

## Providers

| Call | Notes |
| --- | --- |
| `google(id, secret, redirect_uri)` | |
| `github(id, secret, redirect_uri)` | GitHub has no ID token for people, so the person comes from its API. |
| `microsoft(tenant, id, secret, redirect_uri)` | `tenant` is the id of one tenant as a UUID. `common` does not work. |
| `apple(id, team, key_jwk, redirect_uri)` | `key_jwk` is the private key as a JWK for `ES256`, with the key id as `kid`. |

Every other provider needs its issuer. The plugin reads the rest from the metadata of the provider:

```rust
let id = hyper.oauth.client.Client {
    name: "id",
    issuer: "https://id.example.com",
    client_id: "my-app",
    client_secret: secret,
    redirect_uri: "https://app.example.com/auth/id/callback",
}
```

These fields change one of the calls or your own client, such as `Client { keep_tokens: true, ..google }`:

| Field | Meaning |
| --- | --- |
| `auth` | `.SecretBasic` (default), `.SecretPost`, `.PrivateKeyJwt` with `key_jwk`, or `.None` for a public client |
| `scopes` | What to ask for. The default is `openid profile email` |
| `id_token_alg` | The algorithm that the client is registered with. The default is `RS256`, which [needs AWS-LC](cryptography.md#without-rsa) |
| `max_age` | The person signed in at the provider at most this many seconds ago |
| `acr` | One of these authentication classes was used |
| `userinfo` | Asks the UserInfo endpoint too |
| `params` | More parameters of the request, such as `("prompt", "select_account")` |
| `after_login`, `after_logout` | Paths of the app. The default is `/` |
| `error_page` | A path of the app that gets `?error=<code>` when a sign-in fails. Without it, the answer is a problem in JSON |
| `post_logout_redirect_uri` | Where the provider sends the person after a sign-out, as it is registered |
| `keep_tokens` | Keeps the access token and the refresh token in the session |
| `backchannel_logout` | Takes logout tokens |
| `dpop_jwk` | A private JWK. The access tokens then belong to this key (DPoP) |
| `insecure` | Cookies for plain HTTP on a machine that is not `localhost`. Never for a public site |

## Accounts

`Accounts.Direct` gives everybody the account `google:<sub>` without scopes. Write your own layer to look people up, to give them scopes, or to refuse them with `.None`:

```rust
layer Staff: hyper.oauth.client.Accounts needs { Users } {
    fn find(who: hyper.oauth.client.Identity) -> Option<hyper.oauth.client.Account> {
        let user = Users.of(who.provider, who.subject) ?? return .None
        .Some(hyper.oauth.client.Account { subject: user.id, scopes: user.scopes })
    }
}
```

`who.text("email")` reads a claim. Do not look a person up by the email alone. Whoever gets that address at one provider would get the account of another person.

## Call the API of the provider

With `keep_tokens: true`, an operation reads the access token of the person:

```rust
fn calendar(c: hyper.Ctx) -> str {
    let token = hyper.oauth.client.access_token(c) ?? return "sign in again"
    fetch_calendar(token)
}
```

The plugin refreshes the token 30 seconds before it ends. When requests come at once, only one of them sends the refresh token. When the provider refuses it, `access_token` gives `.None`, and the person stays signed in.

A new token stays also when your operation fails, and when the provider has an outage. It is never sent a second time, because many providers take that for theft and end the sign-in.

With `dpop_jwk`, the token belongs to that key. Each request with it then needs a proof, for the same method and address:

```rust
let signer = hyper.jose.Signer.from_jwk(dpop_jwk)?
defer hyper.jose.Signer.wipe(move signer)
let proof = hyper.oauth.proof(signer, "GET", url, token)?
let req = http.ClientRequest.get(url).with_header("Authorization", "DPoP $token")?.with_header("DPoP", proof)?
```

Loading a key is slow, so an app that does this often [holds the signer](jose.md#sign) in its layer.

## When a sign-in fails

| Code | Status | Reason |
| --- | --- | --- |
| `sign_in_denied` | `403` | The person or the provider said no |
| `sign_in_expired` | `400` | The sign-in took more than 10 minutes, was used, or began in another browser |
| `sign_in_malformed` | `400` | The answer has no code, or a parameter twice |
| `sign_in_wrong_issuer` | `400` | The answer names another provider |
| `sign_in_bad_token` | `502` | The token of the provider is not valid |
| `sign_in_no_account` | `403` | `Accounts` gave `.None` |
| `sign_in_unavailable` | `503` | The provider or the store does not answer |
| `sign_in_misconfigured` | `500` | The provider refused the client, or has no such endpoint |

The reason goes to `std.Log`, without tokens, codes or secrets.

## What is checked

- Every request uses PKCE with `S256`, a `state` and a `nonce`. A `state` works once, for 10 minutes, in the browser that started the sign-in.
- The issuer is checked in the metadata, in the answer (RFC 9207) and in the ID token.
- The ID token is checked as OpenID Connect Core says: signature, algorithm, `iss`, `aud`, `azp`, `exp`, `iat`, `nonce`, `at_hash`, and `auth_time` and `acr` when the client asked for them.
- The person returns only to a path of the app.

## Limits

- With `hyper_awslc.Live`, AWS-LC checks the signature of the ID token and speaks TLS. Nobody has audited Blood's bindings to it, nor the code that reads the token and compares its claims.
- `http.Client.Host` reaches only public addresses over HTTPS. For a provider on your machine, see `examples/oauth`. Its `run.sh` also starts a provider.
- An ID token with a shared secret (`HS256`), encrypted tokens, and a signed answer of UserInfo are not supported.
- `keep_tokens` writes the tokens into the store as they are. Protect the store as you protect passwords.
- The store holds the sign-ins on their way and the marks of the back-channel logout. `hyper.store.Memory` drops entries when it is full.
- Mutual TLS is not supported.
