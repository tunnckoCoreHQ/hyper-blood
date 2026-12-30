---
description: Sign a person in with a cookie, protect it against other sites, and end it everywhere
---

# Sessions

A session keeps a person signed in with a cookie. The cookie holds a random id, and the [store](store.md) holds everything else under the hash of that id.

Do not use this in production. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

```rust
provide {
    std.sys.Host, hyper_awslc.Live, hyper.store.Memory(64 * 1024 * 1024), SiteLive, Site.App,
    hyper.session.Sessions(hyper.session.Config {}),
} { hyper.serve(8080)? }
```

An operation reads and changes the session through `hyper.Ctx`:

```rust
fn login(mut c: hyper.Ctx, who: Login) -> str fails { LoginError } {
    let user = check_password(who)?
    hyper.session.sign_in(mut c, user.id, user.scopes)
    "welcome"
}
```

| Function | What it does |
| --- | --- |
| `sign_in(mut c, subject, scopes, acr, amr)` | Signs the caller in, under a new id. The last two say how strong the proof was and how it was done, and most apps leave them out |
| `signed_in(c)` | Who signed in, when, and how. It is about the session, also when the request brings a token |
| `set_scopes(mut c, scopes)` | Changes what the caller may do, under a new id |
| `sign_out(mut c)` | Ends this session, also when the operation fails after it |
| `sign_out_everywhere(mut c)` | Ends every session of the caller |
| `get(mut c, key)`, `set(mut c, key, value)`, `remove(mut c, key)` | Values of the session, as text |
| `set_always(mut c, key, value)` | Like `set`, and it counts also when the request fails. For what comes only once, such as a new token of a provider |
| `csrf_token(c)` | The token for a form |
| `current(c)` | The handle of this session |

A session with a subject makes the [caller](api.md#access), so `auth: true` and `scopes` work. The first `set` starts a session for a visitor too, and its values stay after the sign-in. The values of one subject never go to another one.

`sign_in` and `set_scopes` count only when the operation goes well. After an answer of `400` or more, nobody is signed in, and the values that it set are lost. So an operation can call `sign_in` first and refuse the request afterwards.

These functions do nothing without the plugin `Sessions`.

## The sessions of a person

These functions need the store, so the layer of your API says `needs { hyper.store.Store }`.

- `sessions_of(subject)` lists the sessions, with a handle, the times and the browser. The handle is of no use to sign in.
- `end(subject, handle)` ends one.
- `end_all(subject, except)` ends all of them, but not the one with the handle `except`. Call it when a password changes.

## Settings

| Field of `Config` | Default | What it is |
| --- | --- | --- |
| `idle_ms` | 7 days | A session ends when nobody uses it for this long |
| `absolute_ms` | 30 days | A session ends this long after the sign-in, at most 400 days |
| `max_per_subject` | 50 | One more sign-in ends the oldest session |
| `cookie`, `csrf_cookie` | `session`, `csrf` | The names of the cookies, after `__Host-` |
| `same_site` | `Lax` | The attribute `SameSite` |
| `insecure` | `false` | Cookies without `Secure` and `__Host-`, for plain HTTP that is not `localhost` |
| `csrf` | on | See the next section |

A setting that cannot work stops the app at boot with `hyper.BadConfig`.

## Requests from other sites

A `POST`, `PUT`, `PATCH` or `DELETE` with a session cookie passes only when both of these hold. Else it gets `403`.

1. The browser says that it comes from the site itself, in `Sec-Fetch-Site`, or in `Origin` for an older browser. The code is `cross_site_request`.
2. It has the token of the session, in the header `X-CSRF-Token` or in the form field `csrf_token`. The code is `csrf_token_mismatch`.

A script reads the token from the cookie `__Host-csrf`. It changes with each sign-in, so read it for each request:

```js
const token = document.cookie.match(/__Host-csrf=([^;]+)/)?.[1]
await fetch("/count", { method: "POST", headers: { "X-CSRF-Token": token } })
```

- A request whose caller comes from a token or an API key needs none, when that plugin is after `Sessions` in `provide`.
- A `POST` from another site cannot sign a visitor in.
- `csrf: hyper.csrf.Config { trusted_origins: ["https://admin.example.com"] }` lets another origin in. It still needs the token.
- A page without scripts sends the token as the field `csrf_token` of its form. Your operation does not have to know that field.
- `@hyper.meta(csrf: "off")` on an operation turns both checks off, such as for a sign-in provider that answers with a `POST`.
- A plugin that checks the requests to its own paths by itself says so with [`guard_themselves`](api.md#paths-settings-and-failures-of-a-plugin).

## Two requests at once

Changes to different keys are both kept. When an operation reads a key and then changes it, and another request changed that key in between, the answer is `409 session_conflict` and the session stays as the other request left it.

The operation did run, so change the session before you do something that cannot be done twice. A request that ran while its session ended never brings it back.

## Caches

An answer that sets a cookie always has `Cache-Control: no-store`, whatever the operation said. Cookies are set on a new session, on a sign-in, on new scopes and on a sign-out only. Other answers to a session have `private, no-cache`, unless the operation sets its own.

Put `Sessions` after a plugin that caches or compresses.

## When the store is down

A request with a session cookie gets `503`, and so does a sign-in. Other requests go on.

`Memory` drops the entries that nobody used for the longest time when it is full. A dropped session is signed out. The sessions of visitors have a share of their own, so a flood of visitors drops other visitors first and not the people who are signed in.
