# JOSE

The folder `pkg/hyper/jose` signs and verifies tokens for every part that needs one: the JWT plugin, OAuth and OpenID. It adds the JSON formats, and leaves the cryptography to Blood.

## Keys choose the algorithm

A key is bound to one algorithm when it is made, in [[pkg/hyper/jose/key.blood]]. The header of a token can only agree with it or be refused.

This closes the attack where a public RSA key becomes the secret of an `HS256` token. An RSA JWK often names no `alg`, so a key set binds it to `RS256` and does not take the word of the token.

## A signer is linear

The compiler refuses a program that drops a signer without a wipe. A key that verifies is a plain value, because most of them are public.

An RSA signer also keeps the checked form of its key. Loading one proves both primes, which takes two seconds in a build without optimization, so no function takes a JWK and signs in one step.

A layer holds its keys as [[pkg/hyper/jose/signers.blood]], in a mutex, because a signer is not made for two threads at once. The mutex is a part of the type and cannot hide inside of `Signers`: Blood takes no linear struct as the state of a shared layer, only the mutex itself.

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

The script `cross.ts` makes the JavaScript tokens. It also checks the tokens of Blood with `jose`, which CI does not run. The test names each Wycheproof vector whose answer differs here, with the reason.
