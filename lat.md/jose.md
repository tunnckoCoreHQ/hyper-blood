# JOSE

The folder `pkg/hyper/jose` signs and verifies tokens for every part that needs one: the JWT plugin, OAuth and OpenID. It adds the JSON formats, and leaves the cryptography to the layer of the app.

## Keys choose the algorithm

A key is bound to one algorithm when it is made, in [[pkg/hyper/jose/key.blood]]. The header of a token can only agree with it or be refused.

This closes the attack where a public RSA key becomes the secret of an `HS256` token. An RSA JWK often names no `alg`, so a key set binds it to `RS256` and does not take the word of the token.

## Which code signs

noble-blood has every algorithm, and `main` chooses what runs under it. [[0008-noble-blood-has-the-cryptography]] says why, and what is missing without C code.

[[pkg/hyper/jose/key.blood]] and [[pkg/hyper/jose/signer.blood]] pick the function by the algorithm of the key. A secret key of noble-blood names its algorithm in its type, and a `Signer` can have any. So a signer holds the bytes, and makes the key for each signature.

- **RSA is the exception.** Reading such a key checks its primes, which is slow, so a signer holds the key itself. A public RSA key is read one time too.
- **A point.** JWK has both coordinates, and noble-blood takes the compressed form. A key holds the two, so that a check does not compress the point again. The conversion refuses a point that is not on the curve.
- **A high `s` of `ES256K`.** RFC 8812 allows it and OpenSSL makes it for half of its tokens. noble-blood checks only the low one, and has the function that turns one into the other.

## A signer is linear

The compiler refuses a program that drops a signer without a wipe. A key that verifies is a plain value, because most of them are public.

A private key signs once when it loads, and the public half checks that. So a key with a wrong part never signs a token. An RSA key is slow to load, so no function takes a JWK and signs in one step. noble-blood does this for RSA when it reads the key, with the primes too.

A layer holds its keys as [[pkg/hyper/jose/signers.blood]], in a mutex, because a signer is not made for two threads at once. The mutex is a part of the type and cannot hide inside of `Signers`: Blood takes no linear struct as the state of a shared layer, only the mutex itself.

## The wipes

A signer wipes its key, and the functions that load, make or use a key wipe their own copies. A reader needs another bug that shows the memory of the server, so this is a second line of defense.

- **The text of a JWK.** [[pkg/hyper/jose/signer.blood]] wipes the members that it reads out of a private JWK. The text that the caller passes in belongs to the caller, and so does the one that `generate_jwk` returns.
- **The stack.** noble-blood wipes what its functions leave there.

The secrets of sessions and API keys are not wiped. They come with each request, and the server holds them in many places.

### The search of the memory

The script [[bench/memory/check.sh]] builds a release and searches its memory after it loads a key, signs, verifies, and wipes the signer. It is a part of `ci / test`, so a key that our code leaves blocks a merge.

- **It looks for the key and for the values between the steps** that give it away, each 8 bytes on their own, because often only a part of a value stays. They are computed in [[bench/memory/search.mjs]], which is another process, so they are never in the memory that it searches.
- **What the signer holds has to be there,** in exactly as many copies as we expect. A planted leak has to be found too, on the stack and on the heap. Else a search that sees nothing would pass.
- **No real key is near.** Each run makes new keys, the program starts with an empty environment, and only the name and the place of a leak are printed.

It runs each algorithm with both names of [[0006-main-names-the-cryptography]], from one program. None of them leaves a part of a key, on the stack or on the heap.

It runs on Linux with x86-64, does not see registers, and tests one build with one version of LLVM.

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

The tests of [[pkg/hyper_awslc/awslc_tests.blood]] run the vectors with AWS-LC too. They also check that a token with each algorithm and a password hash of one name are good for the other. RSA runs only there, and the same functions check that `hyper.Unaudited` refuses it.

The tests of [[pkg/hyper/jose/noble_tests.blood]] have `ES256K` and `ML-DSA`: the examples of RFC 9964, the signatures over secp256k1 of Wycheproof, and tokens in both directions with `jose` and OpenSSL. They run with AWS-LC too. The script `extra.ts` makes the files and checks the tokens, which CI does not run.

The script `cross.ts` makes the JavaScript tokens. It also checks the tokens of both layers with `jose`, which CI does not run. The script `weak.ts` makes the weak RSA keys. The test names each Wycheproof vector whose answer differs here, with the reason.
