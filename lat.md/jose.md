# JOSE

The folder `pkg/hyper/jose` signs and verifies tokens for every part that needs one: the JWT plugin, OAuth and OpenID. It adds the JSON formats, and leaves the cryptography to the layer of the app.

## Keys choose the algorithm

A key is bound to one algorithm when it is made, in [[pkg/hyper/jose/key.blood]]. The header of a token can only agree with it or be refused.

This closes the attack where a public RSA key becomes the secret of an `HS256` token. An RSA JWK often names no `alg`, so a key set binds it to `RS256` and does not take the word of the token.

## Which code signs

Every algorithm goes through `crypto.Crypto`, so `main` chooses AWS-LC or Blood for all of them, as [[0006-main-names-the-cryptography]] says.

The service hashes the message itself, and reads and writes an ECDSA signature as `r || s`, like JOSE. It takes an RSA key as PKCS#8, so [[pkg/hyper/jose/signer.blood]] writes that from the members of the JWK when the key loads.

Blood's service has no `ES256K` and no `ML-DSA-*`. [[0007-more-algorithms-go-around-the-service]] says how they come from noble-blood without a second service.

For an Ed25519 key of small order, one signature fits many messages. So [[pkg/hyper/jose/key.blood]] refuses such a key when it is made, before a layer sees it.

## A signer is linear

The compiler refuses a program that drops a signer without a wipe. A key that verifies is a plain value, because most of them are public.

A private key signs once when it loads, and the public half checks that. So a key with a wrong part never signs a token. An RSA key is slow to load, so no function takes a JWK and signs in one step.

- **The primes.** AWS-LC compares the parts of an RSA key and does not prove that the primes are primes. A number that is none gives a wrong signature, which the first one shows. Blood's own layer proves them, which takes two seconds in a build without optimization.
- **Close primes.** Anybody finds them from the modulus, and AWS-LC does not look. So `are_good_primes` in [[pkg/hyper/jose/signer.blood]] refuses them before a layer sees the key.

A layer holds its keys as [[pkg/hyper/jose/signers.blood]], in a mutex, because a signer is not made for two threads at once. The mutex is a part of the type and cannot hide inside of `Signers`: Blood takes no linear struct as the state of a shared layer, only the mutex itself.

## The wipes

A signer wipes its key, and the functions that load, make or use a key wipe their own copies. A reader needs another bug that shows the memory of the server, so this is a second line of defense.

- **The text of a JWK.** [[pkg/hyper/jose/signer.blood]] wipes the members that it reads out of a private JWK. The text that the caller passes in belongs to the caller, and so does the one that `generate_jwk` returns.
- **The stack after RSA on Blood's own layer.** The compiler keeps parts of the primes in places without a name, which no wipe of a variable reaches. So [[pkg/hyper/unaudited/rsa.blood]] overwrites 64 KiB of the stack after each use of the key. AWS-LC needs no such wipe.
- **A function that only wipes.** LLVM before version 21 can [drop its call](https://github.com/anomalyco/blood/issues/7226) in a release build, and the Clang of Ubuntu 24.04 is version 18. Such a function ends with `let _ = 0u8.black_box()`. The ones in the copied RSA code have no such line, because the compiler puts them into their callers, where they stay.

The secrets of sessions and API keys are not wiped. They come with each request, and the server holds them in many places.

### The search of the memory

The script [[bench/memory/check.sh]] builds a release and searches its memory after it loads a key, signs, verifies, and wipes the signer. It is a part of `ci / test`, so a key that our code leaves blocks a merge.

- **It looks for the key and for the values between the steps** that give it away, each 8 bytes on their own, because often only a part of a value stays. They are computed in [[bench/memory/search.mjs]], which is another process, so they are never in the memory that it searches.
- **What the signer holds has to be there,** in exactly as many copies as we expect. A planted leak has to be found too, on the stack and on the heap. Else a search that sees nothing would pass.
- **No real key is near.** Each run makes new keys, the program starts with an empty environment, and only the name and the place of a leak are printed.

It runs each algorithm with both layers of [[0006-main-names-the-cryptography]], from one program, and `ES256K` and `ML-DSA-65` with `hyper_noble.Live`. These two leave nothing.

It runs on Linux with x86-64, does not see registers, and tests one build with one version of LLVM.

### What the layers leave

`ES256` leaves the key and the nonce on the stack with both layers, until another call overwrites them. `EdDSA` leaves parts of the key with Blood's own code, and nothing with AWS-LC.

The bindings of Blood to AWS-LC hold the key of `ES256` only in numbers on the heap that they clear, so its copy on the stack is from AWS-LC itself. We do not wipe behind either of them, because the fix belongs there.

The script prints this as a note and does not fail. When a note is gone, remove the layer from `leaves` of that algorithm in the script.

## The RSA of Blood's own layer

The RSA private operation of `pkg/tls` is private to that package, and its public functions sign with PSS only, for a key that they prove again. So the folder `pkg/hyper/unaudited` has a copy for `hyper.Unaudited`.

The script `take.ts` writes [[pkg/hyper/unaudited/taken.blood]] from the commit in `package.lock`. It changes names and no arithmetic, and `take.ts check` proves that. CI does not run it.

When Blood gets a new version, run the script again. When `crypto.Unaudited` has RSA, delete the folder.

The file [[pkg/hyper/unaudited/rsa.blood]] reads the PKCS#8, adds the padding, and verifies each signature before it leaves. One wrong signature would give the private key away. It proves the primes when a signer loads, and not again for each signature.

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

The tests of [[pkg/hyper_awslc/awslc_tests.blood]] run the vectors with AWS-LC too. They also check that a token with each algorithm and a password hash of one layer are good for the other, and that both refuse the same broken and weak keys.

The tests of [[pkg/hyper_noble/noble_tests.blood]] do the same for its algorithms: the examples of RFC 9964, the signatures over secp256k1 of Wycheproof, and tokens in both directions with `jose` and OpenSSL. Its script `extra.ts` makes the files and checks the tokens, which CI does not run.

The script `cross.ts` makes the JavaScript tokens. It also checks the tokens of both layers with `jose`, which CI does not run. The script `weak.ts` makes the weak RSA keys. The test names each Wycheproof vector whose answer differs here, with the reason.
