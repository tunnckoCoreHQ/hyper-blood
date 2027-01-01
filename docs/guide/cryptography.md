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
| `hyper_awslc.Live` | [AWS-LC](https://github.com/aws/aws-lc), a library of AWS that is written in C and used widely. Take this one |
| `hyper.Unaudited` | The same in Blood, without RSA. It needs no C code and no download, so take it for tests, and where AWS-LC does not work |

Hyper has no cryptography of its own. It takes all of it from [noble-blood](https://github.com/tunnckoCoreHQ/noble-blood), our library for Blood, and only TLS from Blood's own packages.

An app that uses none of the parts below provides neither. The compiler says when one is missing, with the words `needs noble_blood.core.Crypto` or `needs tls.Tls`. Both names bring the two.

> **Warning.** Do not use this in production, with either of these names. Blood is a pre-alpha language. Nobody has audited noble-blood, the code of Blood between your app and AWS-LC, or what runs in Blood below.

## What runs where

| Part | With `hyper_awslc.Live` | With `hyper.Unaudited` |
| --- | --- | --- |
| [Sessions](sessions.md), their CSRF token | AWS-LC | Blood |
| [Webhooks](webhooks.md) | AWS-LC | Blood |
| [Password hashes](sign-in.md#passwords-in-a-database) | The reference code of Argon2, in C | Blood |
| [Tokens](jose.md) with `HS*`, `EdDSA`, `ES256` and `ES384` | AWS-LC | Blood |
| Tokens with `RS*` and `PS*` | AWS-LC | Refused |
| Tokens with `ES256K` and `ML-DSA-*`, the check | AWS-LC | Blood |
| Tokens with `ES256K` and `ML-DSA-*`, the signature | Blood | Blood |
| [Passkeys](passkeys.md) with `EdDSA`, `ES256` and `ML-DSA-*` | AWS-LC | Blood |
| Passkeys with `RS256` | AWS-LC | Not offered |
| The ID tokens of [a sign-in](oauth-sign-in.md), such as with Google, Microsoft or Apple | AWS-LC | Refused, because they use `RS256` |
| TLS of [the server](server.md#https), the proxy, sign-in, traces, Redis and the command line | AWS-LC | Blood |
| Plain hashes, such as SHA-256 for an `ETag` | Blood | Blood |
| Reading keys, certificates, tokens and JSON | Blood | Blood |

noble-blood checks or repeats a signature with `ES256K`, `ML-DSA-*`, `RS*` and `PS*` before it leaves. Nothing does that for `ES256`, `ES384` and `EdDSA`. Together with a good one, a wrong signature of a broken computer can give the key away.

Random numbers come from the operating system in both cases. During TLS and for a signature with `PS*`, `ES256` or `ES384`, AWS-LC takes them from its own generator, which the operating system seeds.

### Without RSA

No RSA exists in Blood that is fit for this, so `hyper.Unaudited` refuses each part that needs it. What the app says at the start stops the start, and the reason names the algorithm:

```text
error: oauth.client: `id_token_alg` is RS256, and the cryptography that main provides does not have it
```

- **A key of your own** with `RS*` or `PS*`, for tokens, a sign-in, a provider or DPoP, stops the start.
- **A sign-in with a provider** whose `id_token_alg` is `RS256`, the default, stops the start. Google, Microsoft and Apple sign with it.
- **Keys that are fetched** are known only later. A token with one of them gets `401`, with the same reason.
- **Passkeys** offer `EdDSA` and `ES256` only. Many Windows machines then cannot make one.

## What AWS-LC needs

- **C code.** `hyper_awslc` is [a package of its own](install.md#aws-lc). You allow its C code with `--allow-ffi`, for it and for the two packages that it uses.
- **A download.** The first build fetches an archive of 3 MB for the target from `anoma.ly`, and checks its SHA-256. `blood pkg fetch` does the same in advance. After that, a build works offline. Without the archive, an offline build stops with an error, and never takes other cryptography in its place. `blood test` needs the archive too, because Blood links it into every program of a package that lists `hyper_awslc`.
- **Its licenses.** Your program then contains AWS-LC and the reference code of Argon2. Their licenses are in the archive, in the folder `licenses`.
- **A known target.** There is an archive for Linux with glibc, macOS, and Windows on x86-64. There is none for musl, such as on Alpine, and a build for it stops.

Where AWS-LC does not work, write `hyper.Unaudited` in its place, and take `hyper_awslc` out of `package.blood`. Without RSA nothing else changes: tokens and password hashes of one are good for the other.

## Post-quantum tokens

A large quantum computer could forge every signature with RSA, `ES*` and `EdDSA`. Nobody has one yet. `ML-DSA` is made to hold against it, and [tokens](jose.md#algorithms) can use it with both names:

| Algorithm | Standard |
| --- | --- |
| `ML-DSA-44`, `ML-DSA-65`, `ML-DSA-87` | [RFC 9964](https://www.rfc-editor.org/rfc/rfc9964.html) |

**The other side has to know the algorithm.** It is new, so nothing here picks it by itself. Your key does: with a key for `ES256`, the tokens stay `ES256`. Ask each service that reads your tokens first.

## What it costs

These numbers are from one core of a laptop, with programs that were built in release mode. Each is the best of several rounds.

| One token | `hyper_awslc.Live`, sign and verify | `hyper.Unaudited`, sign and verify | Its size |
| --- | --- | --- | --- |
| `HS256` | 1.8 and 3.0 µs | 1.6 and 2.8 µs | 0.2 KB |
| `EdDSA` | 15 and 64 µs | 18 and 33 µs | 0.2 KB |
| `ES256` | 16 and 56 µs | 780 and 390 µs | 0.2 KB |
| `ES384` | 77 and 200 µs | 2,200 and 1,100 µs | 0.2 KB |
| `ES256K` | 320 and 220 µs | 320 and 150 µs | 0.3 KB |
| `RS256`, `PS256` with 2048 bits | 740 and 17 µs | Refused | 0.5 KB |
| `ML-DSA-44` | 750 and 23 µs | 710 and 74 µs | 3.4 KB |
| `ML-DSA-65` | 1,300 and 37 µs | 1,300 and 120 µs | 4.6 KB |
| `ML-DSA-87` | 1,300 and 56 µs | 1,400 and 190 µs | 6.3 KB |

| | `hyper_awslc.Live` | `hyper.Unaudited` |
| --- | --- | --- |
| Loading one RSA key that signs | 63 to 73 ms | Refused |
| One password hash | 17 ms | 22 ms |
| HTTPS requests per second, open connections | 47k | 49k to 53k |
| HTTPS requests per second, a new connection each | 4.8k | 6k |
| The program of `examples/sign_in` | 4.9 MB | 1.7 MB |

- **An RSA key loads slowly** because noble-blood checks that its primes are primes. Load it when the program starts, and keep the signer.
- **`ES256` and `ES384` need AWS-LC to be fast.** Without it, take `EdDSA`, or `HS256` when one server makes and reads the tokens.
- **`ML-DSA`** tries until a signature fits, so one token takes more or less time than these means of 120.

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

A function that signs or checks a token says so in `needs`, with one name:

```rust
fn issue(signer: hyper.jose.Signer, claims: str) -> str needs { hyper.Crypto } fails { hyper.jose.Error } {
    hyper.jose.sign(signer, claims)?
}
```

The name `hyper.Crypto` is the service `noble_blood.core.Crypto`, and an error of the compiler says it by that name. Your package needs no more for it.

To call noble-blood itself, [add its package](https://noble-blood.wgw.lol/docs/guide/install) in the same version that Hyper has. Blood refuses two versions of one repo:

```sh
blood pkg add github:tunnckoCoreHQ/noble-blood@v0.5.1 --path pkg/core --name noble_blood.core
```
