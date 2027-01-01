---
description: JWT, JWS, JWK and JWKS with hyper.jose
---

# Sign and verify tokens

The namespace `hyper.jose` signs and verifies compact JWS tokens and checks the claims of a JWT. It also reads and writes keys as JWK and JWKS.

> **Warning.** Do not protect real accounts with this. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

The functions that sign, verify or load a private key need `crypto.Crypto`, so `main` provides [a layer for it](cryptography.md), such as `hyper_awslc.Live`.

## Sign

Make a key once and keep its JSON where your secrets are:

```rust
let jwk = hyper.jose.generate_jwk(.EdDSA)?
```

Load it when the program starts, and sign the JSON of your claims:

```rust
let signer = hyper.jose.Signer.from_jwk(jwk)?
defer hyper.jose.Signer.wipe(move signer)

let token = hyper.jose.sign(signer, r#"{"iss":"https://id.example","aud":"api","sub":"ada","exp":1900000000}"#, "at+jwt")?
```

A `Signer` is linear. A program that does not wipe it does not compile. Keep one signer for as long as the program signs, because an RSA key is slow to load: about 1 ms with AWS-LC, and 55 ms with `hyper.Unaudited`.

Two threads cannot use one signer at the same time. A server runs operations on [several threads](server.md#slow-operations), so a layer holds its keys in a mutex. `hyper.jose.Signers` loads them, signs with them and wipes them:

```rust
layer Tokens.Live(jwks: Vec<str>): Tokens needs { crypto.Crypto, std.sys.Stdio } fails { hyper.jose.Error } {
    let keys: std.sync.Shared<std.sync.Mutex<hyper.jose.Signers>> = hyper.jose.Signers.load(jwks)?
    defer hyper.jose.Signers.wipe(move keys)
    fn issue(claims: str) -> str fails { hyper.jose.Error } { hyper.jose.Signers.sign(keys, claims, "at+jwt")? }
}
```

`Signers.load` takes several keys, and the first one signs. A key that it refuses [stops the start](server.md#when-the-start-fails), and the reason holds nothing of the key. `Signers.sign` gets the algorithm of another one as its last argument. Inside of `std.sync.Shared.with_mutex(keys, { s => .. })`, `s.signer()?` is the `Signer` itself, for a function that wants one.

## Verify

```rust
let key = hyper.jose.Key.from_jwk(public_jwk)?
let want = hyper.jose.Expect { issuer: .Some("https://id.example"), audience: .Some("api") }
let claims = hyper.jose.verify_jwt(key, token, want, hyper.jose.now())?
```

`now()` needs `std.sys.Clock`. `verify` checks the signature only, and gives the payload as bytes. `peek` reads the header of a token that nobody verified.

A key comes from one of these:

| Call | Key |
| --- | --- |
| `Key.from_jwk(json, alg)` | A JWK |
| `Key.from_pem(alg, text)` | A `BEGIN PUBLIC KEY` block |
| `Key.secret(alg, bytes)` | A shared secret for `HS256`, `HS384` or `HS512` |
| `Key.rsa`, `Key.ec`, `Key.ed25519`, `Key.ml_dsa` | The numbers of a public key |

A key has one algorithm. A token that names another one gets `WrongAlg`. An RSA JWK without an `alg` needs the argument `alg`.

## What is checked

`issuer` and `audience` of `Expect` have no default. Write `.None` to leave one out.

| Field | Default | Meaning |
| --- | --- | --- |
| `issuer` | none | `iss` is this text |
| `audience` | none | `aud` has this text. With `.None`, a token that has an `aud` is refused |
| `subject` | `.None` | `sub` is this text |
| `typ` | `""` | The type in the header. With `""`, only `JWT`, `at+jwt` or no type |
| `leeway` | `30` | The seconds that two clocks may differ |
| `require_exp` | `true` | The token must have an `exp` |
| `max_age` | `.None` | The most seconds since `iat` |
| `required` | `[]` | More claims that must be there |

A token with an `nbf` or an `iat` in the future is refused. So is a header with `crit`, `b64`, `zip` or `enc`, and JSON that has one name twice.

## Key sets

```rust
let set = hyper.jose.KeySet.parse(json)?
let claims = set.verify_jwt(token, want, hyper.jose.now())?
```

A key set picks the key with the `kid` and the algorithm of the token. When more than one key fits, it picks none. `KeySet.parse` leaves out the keys that it cannot use, and every shared secret.

To publish your keys, add `signer.verifier()` to a set and answer with `set.to_json()`. It has the public parts only.

## Algorithms

These sign and verify, and all of them run on [the cryptography that `main` provides](cryptography.md):

- `HS256`, `HS384`, `HS512`
- `RS256`, `RS384`, `RS512`
- `PS256`, `PS384`, `PS512`
- `ES256`, `ES384`
- `EdDSA` with Ed25519

These need [`hyper_noble.Live`](cryptography.md#post-quantum-tokens) in `main`. Without it, a key with one of them is refused, and the reason names the algorithm:

- `ML-DSA-44`, `ML-DSA-65`, `ML-DSA-87`, which are made to hold against a quantum computer. In Blood they are `.ML_DSA_44`, `.ML_DSA_65` and `.ML_DSA_87`
- `ES256K` with the curve secp256k1

Only a key chooses one of them, and who reads the token has to know the algorithm. Their keys come from `generate_jwk`, a JWK, a key set or PEM, like the others. A JWK for `ML-DSA` has the type `AKP`, the public key in `pub`, and the seed of 32 bytes in `priv`.

With AWS-LC, `PS*` and `ES*` take a random number, and so does `ML-DSA`, so the same JSON gives another token each time.

Every other name, such as `none` or `ES512`, is refused with `UnsupportedAlg`.

## Limits

- There is no `ES512`, because Blood's service for cryptography has no P-521.
- RSA keys have 2048 to 4096 bits, and an odd exponent from 65537 up to 33 bits. A private key also needs two primes of about the same size that are not close together. RSA keys are not generated here. This command makes one with [`jose`](https://github.com/panva/jose) for JavaScript, in a folder with that package:

  ```sh
  bun -e 'import * as j from "jose"; const k = await j.generateKeyPair("RS256", { extractable: true }); console.log(JSON.stringify({ ...await j.exportJWK(k.privateKey), alg: "RS256", kid: "1" }))'
  ```

- A private key loads from a JWK and not from PEM.
- A token has at most 16 KiB. One with `ML-DSA` has 3 to 7 KB, so check what your proxy takes in a header.
- A [DPoP proof](oauth-api.md) has `ES256`, `EdDSA`, `ES384` or `PS256`, also with `hyper_noble.Live`.
- Encrypted tokens (JWE) and the JSON form of JWS are not supported.
