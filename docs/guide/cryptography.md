---
description: Which code signs, hashes passwords and speaks TLS, and how main chooses it
---

# Cryptography and TLS

`main` chooses the code that signs, hashes passwords and speaks TLS, with one name in `provide`:

```rust
pub fn main() fails { std.sys.IoError, http.RouteConflict, hyper.BadConfig, hyper.store.Unavailable } {
    provide {
        std.sys.Host, hyper_awslc.Live, hyper.store.Memory(64 * 1024 * 1024), SiteLive, Site.App,
        hyper.session.Sessions(hyper.session.Config {}),
    } { hyper.serve(8080)? }
}
```

| Name | What it is |
| --- | --- |
| `hyper_awslc.Live` | [AWS-LC](https://github.com/aws/aws-lc), a library of AWS that is written in C and used widely, and the reference code of Argon2. Take this one |
| `hyper.Unaudited` | Blood's own code. Nobody has audited it. It needs no C code and no download, so take it for tests, and where AWS-LC does not work |

An app that uses none of the parts below provides neither. The compiler says when one is missing, with the words `needs crypto.Crypto` or `needs tls.Tls`.

> **Warning.** Do not use this in production, with either name. Blood is a pre-alpha language. The code of Blood between your app and AWS-LC is unaudited, and so are the parts below that AWS-LC does not run.

## What runs where

| Part | With `hyper_awslc.Live` | With `hyper.Unaudited` |
| --- | --- | --- |
| [Sessions](sessions.md), their CSRF token | AWS-LC | Blood |
| [Webhooks](webhooks.md) | AWS-LC | Blood |
| Tokens with `HS256`, `HS384`, `HS512` | AWS-LC | Blood |
| Tokens with `EdDSA` | AWS-LC | Blood |
| [Password hashes](sign-in.md#passwords-in-a-database) | The reference code of Argon2 | Blood |
| TLS of [the server](server.md#https), the proxy, sign-in, traces, Redis and the command line | AWS-LC | Blood |
| **Tokens with `RS256`, `RS384`, `RS512`, `PS256`, `PS384`, `PS512`, `ES256`, `ES384`** | **Blood** | Blood |
| Plain hashes such as SHA-256, and the comparison of secrets | Blood | Blood |
| Reading keys, certificates, tokens and JSON | Blood | Blood |

`hyper.jose` calls Blood's own code for RSA and ECDSA. Most providers sign their ID tokens with `RS256`, so [a sign-in with Google or Microsoft](oauth-sign-in.md) and [the keys of an issuer](jwt.md) still depend on code that nobody has audited. Between two apps of your own, take `EdDSA`.

Random numbers come from the operating system in both cases. During TLS, AWS-LC takes them from its own generator, which the operating system seeds. That is why `hyper_awslc` and both of its grants ask for `.Random`.

## What AWS-LC needs

- **C code.** `hyper_awslc` is [a package of its own](install.md). Your `package.blood` allows its C code with `allow_ffi: true`, two grants and the line `ffi: Ffi {}`.
- **A download.** The first build fetches an archive of 3 MB for the target from `anoma.ly`, and checks its SHA-256. `blood pkg fetch` does the same in advance. After that, a build works offline. Without the archive, an offline build stops with an error, and never takes other cryptography in its place. `blood test` needs the archive too, because Blood links it into every program of a package that lists `hyper_awslc`.
- **Its licenses.** Your program then contains AWS-LC and the reference code of Argon2. Their licenses are in the archive, in the folder `licenses`.
- **A known target.** There is an archive for Linux with glibc, macOS, and Windows on x86-64. There is none for musl, such as on Alpine, and a build for it stops.

Where AWS-LC does not work, write `hyper.Unaudited` in its place, and take `hyper_awslc` out of `package.blood`. Nothing else changes: tokens and password hashes of one are good for the other.

## What it costs

These numbers are from a laptop with 12 threads, and an app that was built in release mode with each of the two.

| | `hyper_awslc.Live` | `hyper.Unaudited` |
| --- | --- | --- |
| `HS256`, sign and verify one token | 0.7 and 0.9 µs | 0.4 and 0.6 µs |
| `EdDSA`, sign and verify one token | 15 and 34 µs | 17 and 35 µs |
| One password hash | 18 ms | 20 ms |
| HTTPS requests per second, open connections | 47k | 49k to 53k |
| HTTPS requests per second, a new connection each | 4.8k | 6k |
| The program | 6.5 MB | 3.7 MB |

So AWS-LC is not the faster one here. The reason to take it is that many people have read it.

## In a test

```rust
test "a person signs in" {
    provide {
        std.sys.Host, hyper.Unaudited, hyper.store.Memory(1024 * 1024), SiteLive, Site.App,
        hyper.session.Sessions(hyper.session.Config {}),
    } { assert hyper.call(.Get, "/health").status == 200 }
}
```

The API and its plugins do not notice the difference. The project has no download at all when only its tests need cryptography, and it does not list `hyper_awslc`.

## In your own code

A function that signs or checks says so in `needs`, and its package lists `crypto` in `deps`:

```rust
fn issue(signer: hyper.jose.Signer, claims: str) -> str needs { crypto.Crypto } fails { hyper.jose.Error } {
    hyper.jose.sign(signer, claims)?
}
```
