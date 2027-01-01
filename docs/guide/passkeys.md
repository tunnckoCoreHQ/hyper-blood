---
description: Sign in with a passkey, without a password, on top of sessions
---

# Passkeys

A passkey is a key in a phone, a laptop or a password manager. A person uses it with a finger, a face or a PIN, and there is no password that somebody could steal or guess. `hyper.passkey` follows [WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/), which all current browsers have.

> **Warning.** Do not protect real accounts with this. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

## Add it to an app with sessions

Two lines go into `main`, between your API and [`Sessions`](sessions.md):

```rust
pub fn main() needs { std.sys.Host } fails { std.sys.IoError, http.RouteConflict, hyper.BadConfig, hyper.store.Unavailable } {
    provide {
        hyper_awslc.Live, hyper.store.Memory(64 * 1024 * 1024), SiteLive, Site.App,
        hyper.passkey.InStore, hyper.passkey.Login(hyper.passkey.Config { origin: "http://localhost:8080" }),
        hyper.session.Sessions(hyper.session.Config {}),
    } { hyper.serve(8080)? }
}
```

The page needs one script and two buttons:

```html
<script src="/passkey/script.js" defer></script>

<button data-passkey="sign-in">Sign in with a passkey</button>
<button data-passkey="add">Add a passkey</button>
<p data-passkey="error"></p>
```

- **`add`** is for a person who is signed in. It gives their account a passkey.
- **`sign-in`** asks for no name. The browser shows the passkeys that it has for the site, and the chosen one starts a session.
- After that the page loads again, or goes to the address in `data-next`.
- A failure writes its text into the element with `data-passkey="error"`, and sends the event `passkey:error` with [the code](#what-is-refused) in `detail`.

The first sign-in of a new person is yours: a link in an email, a password, or [a provider](oauth-sign-in.md). Call `hyper.session.sign_in` there, and show the button `add`. [`examples/passkeys`](https://github.com/tunnckoCoreHQ/hyper-blood/blob/master/examples/passkeys/main.blood) is a whole app without passwords.

## Settings

| Field | Default | What it is |
| --- | --- | --- |
| `origin` | none | The address of the site as the browser shows it, without a path. `https`, or `http` for `localhost` |
| `name` | the host | What the browser calls the site |
| `rp_id` | the host | The domain that the passkeys belong to. `shelf.example` shares them between `a.shelf.example` and `b.shelf.example` |
| `more_origins` | `[]` | Other origins under `rp_id` |
| `algs` | `EdDSA`, `ES256`, `RS256` | The algorithms of new passkeys, the best first |
| `prefix` | `/passkey` | Where the script and the routes are |

**Choose `rp_id` once.** A passkey works only for the domain that it was made for. With another `rp_id`, or another `origin` without one, every passkey is useless.

Keep all three algorithms. Most phones make `ES256`, and many Windows machines only `RS256`. A browser makes no passkey for an IP address, so use `localhost` and not `127.0.0.1`.

## Keep the passkeys

`InStore` keeps them in the [store](store.md) of your app, and the name that the browser shows is the subject. With `hyper.store.Memory` they are gone after a restart, so a small app takes [`hyper_sqlite.Store`](store.md#sqlite). `hyper.passkey.remove(subject, id)` deletes one.

For your own database, write a layer of `hyper.passkey.Passkeys`. Each function is one statement, and this table holds it all:

```sql
CREATE TABLE passkeys (id TEXT PRIMARY KEY, subject TEXT NOT NULL REFERENCES users (id), record TEXT NOT NULL);
```

| Function | What it asks the database |
| --- | --- |
| `person(subject)` | The name that the browser shows, and the scopes. `.None` for somebody who may not sign in |
| `of(subject)` | `SELECT id, subject, record FROM passkeys WHERE subject = ?` |
| `find(id)` | `SELECT id, subject, record FROM passkeys WHERE id = ?` |
| `add(p)` | `INSERT INTO passkeys VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING`. `true` when it wrote a row |
| `swap(id, was, record)` | `UPDATE passkeys SET record = ? WHERE id = ? AND record = ?`. `true` when it changed a row |

- **`record` is text of this library.** Store it letter for letter. A column such as `jsonb` writes it in another order, and then `swap` never finds it.
- **`add` never replaces a row.** Else a stranger who knows the id of a passkey could take it over.
- **`swap` compares and writes in one step.** Of two sign-ins with the same counter, only one may pass.

A page that lists them calls `Passkeys.of(subject)`. `added_ms()` of a passkey says when it was added, and `synced()` whether it is on more than one device. To delete one, compare the subject too: `DELETE FROM passkeys WHERE id = ? AND subject = ?`. Its sessions go on, and `hyper.session.end_all(subject)` ends them.

## What is checked

- **The challenge** is random, works once and for five minutes, and for a new passkey only for the person who asked.
- **The origin** of the page, in the header of each request and in what the device signed. So a page with another address gets nothing, also when it looks the same.
- **The domain,** the presence of the person, and that the device knew them by a finger, a face or a PIN.
- **The counter** of the device, when it has one. A number that does not grow can mean a copied passkey, and is refused. A passkey that syncs has no counter.
- **The signature,** with the algorithm of the stored key.

The session says how the person signed in. `hyper.session.signed_in(c)` has `amr` with `user`, `mfa`, and `hwk` for a passkey in one device or `swk` for one that syncs.

### What is refused

| Code | Status | When |
| --- | --- | --- |
| `passkey_refused` | 401 | The passkey is unknown, or something in its answer is wrong. It is the same answer for all of it |
| `passkey_expired` | 400 | The dialog was open for too long, or the answer came twice |
| `passkey_not_added` | 400 | The device gave no key that the app can use |
| `passkey_taken` | 409 | The passkey is there already |
| `passkey_sign_in_first` | 401 | `add` without a session. An API key or a token does not count |
| `passkey_wrong_origin` | 403 | The page is at another address than `origin` |

## Post-quantum passkeys

With [`hyper_noble.Live`](cryptography.md#post-quantum-tokens) in `main`, an app can offer `ML-DSA` first. A device that does not have it takes one of the others:

```rust
hyper.passkey.Config { origin: "https://shelf.example", algs: [.ML_DSA_65, .EdDSA, .ES256, .RS256] }
```

Few devices have it yet. Without `hyper_noble.Live`, the app does not start with this list. Do not take `hyper_noble` away again while somebody has such a passkey, because they could not sign in any more.

## In a test

`hyper.testing.Authenticator` is a device without a person. It answers the routes as the script of the page does:

```rust
test "ada signs in with her phone" {
    provide {
        hyper.Unaudited, std.sys.Host, hyper.store.Memory(1024 * 1024), SiteLive, Site.App, hyper.passkey.InStore,
        hyper.passkey.Login(hyper.passkey.Config { origin: "https://shelf.example" }), hyper.session.Sessions(hyper.session.Config {}),
    } {
        let (ada, phone) = (hyper.testing.Visitor {}, hyper.testing.Authenticator.new()?)
        phone.add(mut ada, "https://shelf.example")?.expect_problem(401, "passkey_sign_in_first")
    }
}
```

Its fields `flags`, `count`, `handle` and `rp_id` make a device that lies.

## Limits

- **The attestation is neither asked for nor checked.** It would say which model a device is. So the app cannot allow only some models, and `hwk` is what the device says about itself.
- **Any session can add a passkey,** also one on a laptop that somebody left open. Tell the person by email when it happens.
- **No passkey as a second factor** after a password, and no old security keys that cannot hold a passkey. Both need a name first, and that tells a stranger who has an account.
- **No page in a frame** of another site.
- **With [the plugin for the security headers](http-plugins.md),** the page needs `("script-src", "'self'")` and `("connect-src", "'self'")`. The script has no inline part, so it needs no nonce.
