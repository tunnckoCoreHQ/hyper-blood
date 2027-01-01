---
description: Turn an app into an OAuth 2.1 server and an OpenID provider with hyper.oauth.provider
---

# OAuth and OpenID provider

The plugin `hyper.oauth.provider.Provider` adds the endpoints of an OAuth 2.1 server and of an OpenID provider to your app. Your app keeps the accounts, the sign-in page and the session. The plugin never sees a password.

> **Warning.** Do not protect real accounts with this. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

The app in `examples/id` runs as it is, with a sign-in page and one API. The script `examples/oauth/run.sh` starts it together with an app that signs people in there, so you can click through the whole flow at `http://localhost:8080`.

```rust
provide {
    std.sys.Host
    std.os.Libc
    hyper_awslc.Live
    std.Log.Null
    hyper.store.Memory(64 * 1024 * 1024)
    NotesLive
    Notes.App
    People
    hyper.oauth.provider.Clients.Fixed(clients)
    hyper.oauth.provider.Keys.Live([private_jwk], "")
    hyper.oauth.provider.Provider(hyper.oauth.provider.Config { issuer: "https://id.example" })
    hyper.session.Sessions(hyper.session.Config {})
    hyper_peers.SocketPeers
} { hyper.serve(8080)? }
```

The provider limits how often one address starts a sign-in, so the server does not start without a source for the [address of the caller](api.md#the-address-of-the-caller). `SocketPeers` is in [a package of its own](install.md#the-address-of-the-caller).

`Sessions` stands after `Provider` in `provide`, so that the provider sees the session of a request.

## Endpoints

| Path | What it does |
| --- | --- |
| `/.well-known/openid-configuration` and `/.well-known/oauth-authorization-server` | Tell a client everything below |
| `/oauth/authorize` | Starts a sign-in |
| `/oauth/token` | Gives tokens for a code, a refresh token, or to the client itself |
| `/oauth/userinfo` | The claims of the account |
| `/oauth/jwks` | The public keys |
| `/oauth/revoke` | Ends a sign-in at a client |
| `/oauth/introspect` | Says whether a token is good |
| `/oauth/push` | Takes an authorization request from the client itself (RFC 9126) |
| `/oauth/device/start` and `/oauth/device` | Sign in a device that shows a code (RFC 8628) |
| `/oauth/sign-out` | Ends the session at your app, and goes back to the client |
| `/oauth/register` | Lets clients register themselves (RFC 7591). Only with `registration: true` |

The field `prefix` of the config replaces `/oauth`.

## Your accounts and pages

Your app writes a layer for the service `Accounts`, with the sign-in page and what it knows about an account. With [sessions](sessions.md), that is all:

```rust
layer People: hyper.oauth.provider.Accounts {
    fn sign_in(mut c: hyper.Ctx, ask: hyper.oauth.provider.Ask) -> http.Response {
        let to = hyper.oauth.Params.new()
        to.add("to", ask.return_to)
        http.Response.empty(303).with_header("Location", to.onto("/login"))
    }
    fn claims(subject: str, scopes: Vec<str>) -> Option<str> { .Some("{}") }
}
```

Your operation behind `/login` checks the password, calls `hyper.session.sign_in(mut c, user.id)`, and sends the browser to `hyper.oauth.local_path(to)`.

| Function | What it does |
| --- | --- |
| `sign_in(c, ask)` | Shows your sign-in page or redirects to it. After the sign-in, send the browser to `ask.return_to` |
| `claims(subject, scopes)` | Gives what you know about the account as JSON. `.None` ends the tokens of an account that is gone |
| `page(c, page)` | Shows the consent page or an error. Without yours, it is `plain_page(page)`, which has no style |
| `signed_in(c)` | Who is signed in, and since when. Without yours, it asks `hyper.session` |
| `sign_out(c)` | Ends the session. Without yours, it ends the one of `hyper.session` |

- The time of a sign-in is when the person last gave the password or the passkey, and not when the session was last used. The parameters `max_age` and `prompt=login` depend on it. With `hyper.session` it is the last `sign_in`, so do not call that for anything else.
- `hyper.session.sign_in(mut c, user.id, [], acr, ["pwd", "otp"])` also says how strong the proof was and how it was done. The ID tokens have both.
- The forms of the provider need no CSRF token. Your sign-in page does, when somebody is signed in already.
- With `ask.prompt == "login"`, ask for the password again, also when somebody is signed in.
- Your consent form posts the fields `ticket` and `decision` (`allow` or `deny`) to `ask.action`. Show `ask.destination`, because a client can call itself anything.
- Give only the claims that the scopes allow. `email` is for the scope `email`.

The plugin `hyper.csp` stops every form by default. Behind it, set `form-action` to `'self'` and the addresses of your clients.

## Clients

```rust
let clients = [
    hyper.oauth.provider.Client { id: "web", name: "Web app", redirect_uris: ["https://app.example/cb"], auth: .Secret, secret_hash: hash },
    hyper.oauth.provider.Client { id: "cli", name: "Tool", redirect_uris: ["http://127.0.0.1/cb"] },
]
```

`Clients.Fixed` takes a list. To read them from a database, write your own layer for the service `Clients`.

| Field | Default | Meaning |
| --- | --- | --- |
| `redirect_uris` | `[]` | Where the browser may go back to. The text must be the same. Only the port of a loopback address may differ |
| `sign_out_uris` | `[]` | Where the browser may go after a sign-out. The text must be the same |
| `auth` | `.None` | `.None` is an app that cannot keep a secret. `.Secret` sends a secret. `.PrivateKey` signs a JWT |
| `secret_hash` | `""` | `hash_secret(secret)`. Make the secret from 32 random bytes, because this hash is fast |
| `jwks` | `""` | The public keys for `.PrivateKey` |
| `grants` | code and refresh | `authorization_code`, `refresh_token`, `client_credentials`, and `hyper.oauth.provider.DEVICE` |
| `scopes` | `[]` | The scopes that the client can get. Empty means all of them, but none for `client_credentials` |
| `id_token_alg` | `""` | The algorithm of its ID tokens. Empty means the first signing key |
| `trusted` | `false` | Skips the consent page. Only for your own apps |
| `pairwise` | `false` | Gives the client subjects that no other client sees. Needs `pairwise_secret` in the config |
| `serves` | `[]` | The resources that this client is the API of, so that it can introspect their tokens |

## Signing keys

`Keys.Live(signing, published)` takes private JWKs, one for each algorithm. The first one signs the access tokens. The page [Sign and verify tokens](jose.md) says how to make one.

Many OpenID clients expect `RS256`. Add an RSA key and set `id_token_alg: "RS256"` on those clients. This package makes no RSA keys, so make it with another tool.

To change a key:

1. Put the public part of the new key in `published`, as a JWKS document, and wait an hour.
2. Sign with the new key, and put the public part of the old one in `published`.
3. Drop the old key when the longest of its tokens has expired.

## Tokens for your APIs

List each API in `resources`. A client asks for it with the parameter `resource`, and the token then works at that API only. An access token is a JWT, so an API elsewhere checks it with [the JWT plugin](jwt.md) and `typ: "at+jwt"`.

When the API is in the same app, use [the plugin for APIs](oauth-api.md) with `hyper.oauth.provider.OwnTokens(issuer, audience)` as its `Tokens`. It also sees at once that a sign-in was revoked. An API elsewhere sees it when the access token expires.

A client that acts for itself has its own id as `sub`. The layers `OwnTokens` and `Tokens.Jwt` call it `client:` and the id, so no client can pass for an account.

A token for an API does not open `/oauth/userinfo`. A client with the scope `openid` gets one that does with `resource` set to the issuer.

## MCP clients

An MCP client finds your provider, registers itself and signs the person in. Three settings make that work:

```rust
let config = hyper.oauth.provider.Config { issuer: "https://id.example", resources: ["https://id.example/mcp"], registration: true, scopes: ["openid", "offline_access", "notes"] }
```

Put the MCP plugin inside of `hyper.oauth.resource.Guard` with the same resource. The guard serves the metadata that leads the client to your provider. Give its address, `https://id.example/.well-known/oauth-protected-resource/mcp`, to the MCP plugin as `resource_metadata`.

Anybody can register a client under any name. Such a client always gets the consent page, which says that nobody checked it. An error stays on your server and does not send the browser to an address of the client.

## Devices

A television calls `/oauth/device/start`, shows the code, and asks `/oauth/token` every five seconds. The person opens `/oauth/device`, enters the code and agrees. The code works once and for ten minutes.

Somebody can send their own code to another person. So the page asks each time, also for a `trusted` client, and says to continue only when the device is in front of them. Keep that sentence in your own page.

## Sign-out

A client sends the browser to `/oauth/sign-out` with the ID token as `id_token_hint`. When it is the one of the person who is signed in, the session ends at once. Else the person is asked, because any site can link to this address. Tokens that a client holds live on until they are revoked.

A client that registered itself gets the browser back only after the person has confirmed the sign-out. When nobody is signed in, the browser stays on your page.

## Settings

| Field | Default | Meaning |
| --- | --- | --- |
| `scopes` | `openid profile email offline_access` | The scopes that exist. Others are left out of the tokens |
| `access_seconds` | `900` | The life of an access token |
| `id_seconds` | `3600` | The life of an ID token |
| `refresh_seconds` | 30 days | How long an unused refresh token lives |
| `grant_seconds` | 365 days | How long one sign-in can be refreshed |
| `consent_seconds` | 90 days | How long a consent is remembered. `0` asks each time |
| `registration` | `false` | Lets clients register themselves |
| `registered_seconds` | 365 days | How long such a client lives |
| `require_pushed` | `false` | Refuses a request that the client did not push |
| `tries` | `20` | The failed client authentications in a minute, for each address and client. Also the codes of a device that one person may enter in a minute |
| `starts` | `60` | The authorization requests in a minute from one address |

The limits need [the address of the caller](api.md#the-address-of-the-caller). Without it, all callers share the count of failures of a client, and `starts` does nothing.

## What it refuses

- Every client needs PKCE with `S256`, and no setting turns that off. There is no implicit flow and no password grant.
- A code works once and for a minute. A second use ends the tokens of the first one.
- A refresh token works once. When an old one comes back, all tokens of that sign-in end. A client that lost the answer to a refresh must therefore sign in again.
- A client on a loopback address or with a scheme of its own gets the consent page each time, because any app can take its name.
- An OpenID client gets a refresh token only with the scope `offline_access`.
- Codes, refresh tokens and tickets are in the store as a hash only.

## Limits

- It cannot get the OpenID certificate for the basic profile, because that test sends most requests without PKCE. The one for the discovery document passes.
- The userinfo endpoint takes the access token in the header only, not in a form.
- `acr_values` is a wish. Your sign-in page sees it, and a client has to check the `acr` in the ID token.
- The answer goes back in the query only. There is no `form_post`, no request object and no `claims` parameter.
- There is no DPoP and no mutual TLS, so whoever has an access token can use it.
- A sign-out at your app does not reach the other clients. There is no back-channel logout.
- A client that registered itself cannot change or delete its registration, and cannot use `private_key_jwt`.
- The store in memory drops old entries when it is full. A sign-in can then end early. What a stranger can write has a share of its own, so a flood of requests drops unfinished sign-ins first and no tokens. Use [SQLite or Redis](store.md) for more than one process.
