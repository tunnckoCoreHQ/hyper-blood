# JOSE

The folder `pkg/hyper/jose` signs and verifies tokens for every part that needs one: the JWT plugin, OAuth and OpenID. It adds the JSON formats, and leaves the cryptography to the layer of the app and to Blood.

## Keys choose the algorithm

A key is bound to one algorithm when it is made, in [[pkg/hyper/jose/key.blood]]. The header of a token can only agree with it or be refused.

This closes the attack where a public RSA key becomes the secret of an `HS256` token. An RSA JWK often names no `alg`, so a key set binds it to `RS256` and does not take the word of the token.

## Which code signs

`HS*` and `EdDSA` go through `crypto.Crypto`, so `main` chooses AWS-LC or Blood for them. That service has no RSA and no ECDSA, so `RS*`, `PS*` and `ES*` call the code of Blood in every app.

AWS-LC takes an Ed25519 key of small order, for which one signature fits many messages, and Blood refuses it. So [[pkg/hyper/jose/key.blood]] refuses such a key before a layer sees it, and both give the same answers.

## A signer is linear

The compiler refuses a program that drops a signer without a wipe. A key that verifies is a plain value, because most of them are public.

An RSA signer also keeps the checked form of its key. Loading one proves both primes, which takes two seconds in a build without optimization, so no function takes a JWK and signs in one step.

A layer holds its keys as [[pkg/hyper/jose/signers.blood]], in a mutex, because a signer is not made for two threads at once. The mutex is a part of the type and cannot hide inside of `Signers`: Blood takes no linear struct as the state of a shared layer, only the mutex itself.

## The wipes

A signer wipes its key, and the functions that load, make or use a key wipe their own copies. A reader needs another bug that shows the memory of the server, so this is a second line of defense.

- **The text of a JWK.** [[pkg/hyper/jose/signer.blood]] wipes the members that it reads out of a private JWK. The text that the caller passes in belongs to the caller, and so does the one that `generate_jwk` returns.
- **The stack after RS256.** The compiler keeps parts of the primes in places without a name, which no wipe of a variable reaches. So [[pkg/hyper/jose/rsa/rsa.blood]] overwrites 64 KiB of the stack after each use of the key. The time of a signature does not change by more than the noise.
- **A function that only wipes.** LLVM before version 21 can [drop its call](https://github.com/anomalyco/blood/issues/7226) in a release build, and the Clang of Ubuntu 24.04 is version 18. Such a function ends with `let _ = 0u8.black_box()`. The ones in the copied RSA code have no such line, because the compiler puts them into their callers, where they stay.

The secrets of sessions and API keys are not wiped. They come with each request, and the server holds them in many places.

### The search of the memory

The script [[bench/memory/check.sh]] builds a release and searches its memory after it loads a key, signs, verifies, and wipes the signer. It is a part of `ci / test`, so a key that our code leaves blocks a merge.

- **It looks for the key and for the values between the steps** that give it away, each 8 bytes on their own, because often only a part of a value stays. They are computed in [[bench/memory/search.mjs]], which is another process, so they are never in the memory that it searches.
- **What the signer holds has to be there,** in exactly as many copies as we expect. A planted leak has to be found too, on the stack and on the heap. Else a search that sees nothing would pass.
- **No real key is near.** Each run makes new keys, the program starts with an empty environment, and only the name and the place of a leak are printed.

It runs each algorithm with both layers of [[0006-main-names-the-cryptography]], from one program.

It runs on Linux with x86-64, does not see registers, and tests one build with one version of LLVM.

### What Blood leaves

Blood signs with `ES256`, `PS256` and, without AWS-LC, `EdDSA`. It leaves parts of the key on the stack, with every version of LLVM from 18 to 23. `EdDSA` with AWS-LC leaves nothing. The script prints this as a note and does not fail.

After `ES256` the whole key and the whole nonce stay there until another call overwrites them. We do not wipe behind those packages, because the fix belongs in them. When a note is gone, remove the layer from `leaves` of that algorithm in the script.

## RS256 comes from a copy

The RSA private operation of `pkg/tls` is private to that package, and its public functions sign with PSS only. OpenID Connect requires `RS256`, so the folder `pkg/hyper/jose/rsa` has a copy.

The script `take.ts` writes [[pkg/hyper/jose/rsa/taken.blood]] from the commit in `package.lock`. It changes names and no arithmetic, and `take.ts check` proves that. CI does not run it.

When Blood gets a new version, run the script again. When `pkg/tls` exports a PKCS#1 v1.5 signature, delete the folder.

The file [[pkg/hyper/jose/rsa/rsa.blood]] adds only the padding, and verifies each signature before it leaves. One wrong signature would give the private key away.

## Signatures of ECDSA

JOSE writes `r || s`, and `pkg/tls` reads and writes DER. The conversion is in [[pkg/hyper/jose/key.blood]], and `pkg/tls` still checks the range of both numbers.

## Remote keys

The layer `Keys.Remote` in [[pkg/hyper/jose/keys.blood]] fetches on demand, because a layer has no task of its own. A token with an algorithm for shared secrets never causes a fetch.

[[pkg/hyper/fetched.blood]] holds what was fetched, for the keys and for the metadata of an issuer. Only one request fetches at a time. The others go on with the old document, and wait when there is none yet: right after a start, all of them would else answer `503` for a moment.

A key that is not there counts as wrong only after a fetch that worked. The issuer may have a new one, and a client that is told `401` throws its token away.

Old keys outlive a failed fetch, so an outage of the issuer does not sign everybody out. The time is limited, because a withdrawn key would else work for as long as somebody blocks the fetch.

A request copies its key out of the lock, and checks the signature outside of it. So the workers do not wait for each other.

## The JWT plugin

The layer in [[pkg/hyper/jwt/jwt.blood]] only finds the caller. The core decides which route needs one, as [[0001-one-derived-definition]] says, so a forgotten plugin opens nothing.

It refuses a wrong token also on a public route, because the client believes that it is signed in. It leaves the header alone when a plugin outside of it has found the caller, so a bearer token of another kind can work beside it.

## Vectors

The folder `pkg/hyper/jose/testdata` holds the examples of the RFCs, the JWS and JWK sets of Project Wycheproof, and tokens of `jose` for JavaScript.

The tests of [[pkg/hyper_awslc/awslc_tests.blood]] run the vectors with AWS-LC too. They also check that a token or a password hash of one layer is good for the other.

The script `cross.ts` makes the JavaScript tokens. It also checks the tokens of Blood with `jose`, which CI does not run. The test names each Wycheproof vector whose answer differs here, with the reason.
