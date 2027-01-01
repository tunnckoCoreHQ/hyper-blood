# noble-blood has the cryptography

Hyper has no code of its own for cryptography. All of it comes from [noble-blood](https://github.com/tunnckoCoreHQ/noble-blood), and only TLS comes from Blood.

This replaces [[0007-more-algorithms-go-around-the-service]], and the parts of [[0006-main-names-the-cryptography]] about the services that our packages ask for.

## What was decided

`hyper` depends on the packages of noble-blood for the interface, the hashes, the curves, RSA and the post-quantum algorithms. They have no C code and no rights, so an app approves nothing new for them.

- **One service.** Every function with a key, a token or a password needs `noble_blood.core.Crypto`. Blood's `crypto.Crypto` is gone.
- **One name for it in an app.** [[pkg/hyper/crypto.blood]] calls it `hyper.Crypto` too, so the package of an app needs no `Dep` for noble-blood to write a function that signs.
- **`main` still writes one name.** `hyper_awslc.Live` has AWS-LC under the cryptography and TLS, and `hyper.Unaudited` has both in Blood. The package `hyper_noble` is gone, because its algorithms are in both.
- **TLS stays with `tls.Tls` of Blood,** because noble-blood has none.
- **Reading is no cryptography.** JWK, PEM, DER, CBOR and the tokens stay here.

## What the names are

There were three names, and two are enough: one with AWS-LC and one without C code. Both keep the name that they had in the releases, so no `main` has to change.

`hyper.PureBlood`, like in noble-blood, was the other candidate for the second one. `Unaudited` says at the place where somebody writes it why it is not the default.

## Without C code there is no RSA

noble-blood has RSA with AWS-LC only. So `hyper.Unaudited` refuses `RS*` and `PS*`, and the reason names the algorithm.

[[pkg/hyper/jose/alg.blood]] asks noble-blood, in `Alg.is_there`. Each part that knows its algorithms at the start asks there, and stops the program: a private key, the keys of `Keys.Fixed`, the `id_token_alg` of a sign-in, the `published` keys of a provider, and the `algs` of passkeys.

- **Keys that are fetched** are known only later. A token with one of them is refused, with the same reason.
- **A list that nobody wrote leaves RSA out.** The default of the passkeys and the metadata of a provider name only what is there.
- **A copy of Blood's RSA code** made this work before. It was 1,500 lines that only we would have kept right.

## How a token is signed

`hyper.jose` calls `sign_randomized` of noble-blood. With AWS-LC, `ES256` and `ES384` then sign in C with a random nonce, and everything else signs as `sign` does.

- **`sign` promises the same bytes each time,** so noble-blood makes it in Blood. For `ES256` that takes about 40 times as long. Nobody needs that promise for a token.
- **The price:** nothing checks a new signature of `ES256` with AWS-LC before it leaves. It was the same when Blood's own package called AWS-LC.

## Plain hashes stay on std

A hash without a key, such as the name of a row in the store, an `ETag` or a PKCE challenge, calls `std.crypto`. It is the code that noble-blood calls too with its pure implementation.

With the service, an app that signs nothing would have to choose its cryptography for an `ETag`. A function that has the service anyway hashes with it, such as the check of a passkey.

## Our checks that went

noble-blood refuses the same keys, so the copies here are gone.

- **Weak RSA keys.** It refuses the keys of CVE-2017-15361, primes that are close together or of very different size, a prime that is none, and numbers that do not fit together.
- **Weak Ed25519 keys.** Such a key now loads, and no signature fits it.
- **The size of an RSA key** may now be 2048 to 8192 bits. Before, 4096 was the most.

## Two packages link one archive

`tls.awslc` of Blood and `noble_blood.awslc` both link AWS-LC, with the same archive and the same checksum, so a program has it one time. With two versions, the code of one would call the other.

So [[tools/move-blood.sh]] compares the two in each move, and stops when they differ. [[development#The version of Blood#noble-blood moves too]] says what happens then.
