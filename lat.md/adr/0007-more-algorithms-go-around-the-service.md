# More algorithms go around the service

Replaced by [[0008-noble-blood-has-the-cryptography]], which takes noble-blood into the library itself. The files that this page names are gone.

`ES256K` and `ML-DSA-*` come from noble-blood, in a layer around `crypto.Crypto`. An app writes `hyper_noble.Live` in place of `hyper_awslc.Live`, and no function of the library needs a second service.

## What was decided

Blood's service `crypto.Crypto` has no operation for these algorithms. `pkg/hyper/jose/extra.blood` sends them through its operations for RSA, with the name of the algorithm in front of the key.

- The layer `hyper_noble.Signatures` in `pkg/hyper_noble/noble.blood` knows these names, runs the algorithm with noble-blood, and hands all else to the layer inside. `pkg/hyper/unaudited/signatures.blood` goes around the service in the same way.
- **Every other layer refuses them.** The contract of the service wants `InvalidKey` for a private key that is no PKCS#8 of RSA, and for an exponent below 65537. A name is no PKCS#8, and the exponent is empty. The tests hold `hyper_awslc.Live`, `hyper.Unaudited` and `crypto.Unaudited` to that.
- So `hyper` has no new package and no new right. An app that does not write `hyper_noble` fetches nothing of noble-blood.
- When Blood's service has these algorithms, `extra.blood` and the layer go, and no app changes.

It reads like a trick, because an operation for RSA carries something else. The comment in both files says so, and nothing outside of these two files sees it.

## What else was tried

The other ways put a second service into the code of apps.

- **A service of our own beside `crypto.Crypto`.** Each function that signs or verifies would name it in `needs`, in the library and in every app, also where nobody uses these algorithms. A `default` layer does not help: Blood takes it only in `main`, and `main` still has to name the service.
- **`noble_blood.core.Crypto` in the library.** Every app would fetch noble-blood, and a `main` would name two kinds of cryptography.
- **A function in the key.** Blood stores no function that needs a service.
- **Functions of their own in the package,** such as `hyper_noble.sign`. Then the JWT plugin, the key sets and OAuth would not know the algorithms.

## Blood's own code for P-256 and Ed25519 stays

`hyper.Unaudited` could take these two from noble-blood, which checks its code for leaks of time. It does not.

- **Ed25519:** both call the same functions of `std.crypto`, so nothing would change.
- **P-256:** the signer of noble-blood takes about 530 µs, and the one of `pkg/tls` 24 µs. `hyper.Unaudited` is for tests and for musl.
- `pkg/tls` stays anyway, for P-384, for RSA and for TLS, and `hyper` would need noble-blood.

## Two packages link one archive

`crypto.awslc` of Blood and `noble_blood.awslc` both link AWS-LC. They name the same archive with the same checksum, so the program has it one time.

That holds only while noble-blood is made for the same Blood. So [[development#The version of Blood#The workflow that keeps up|the workflow]] moves both together.

## What runs in pure Blood

noble-blood checks signatures on AWS-LC and makes them in Blood. AWS-LC draws its own random bytes for `ML-DSA` and ECDSA, and noble-blood promises a signature that it can make again and compare.

- No signature that AWS-LC made before moved away from it. `hyper_noble.Live` runs `ES256`, `EdDSA` and the others as `hyper_awslc.Live` does.
- noble-blood refuses a high `s` over secp256k1, as Bitcoin does. RFC 8812 allows it and OpenSSL makes it for half of its tokens, so the layer turns it into the low one before the check.

## What the algorithms do not have

Three things work with the other algorithms and not with these.

- **A hash for `at_hash`.** OpenID names none for `ML-DSA`. The client leaves that check out there, which OpenID Connect allows for a token that came from the provider over TLS.
- **DPoP.** A proof carries its key, so with `ML-DSA-65` each request would have 7 KB more. Nobody asked for it.
- **A default.** Only a key picks them. The metadata of the provider offers one only when the provider signs with it.
