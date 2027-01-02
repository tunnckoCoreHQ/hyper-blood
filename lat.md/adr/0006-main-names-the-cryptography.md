# Main names the cryptography

[[0008-noble-blood-has-the-cryptography]] replaces what this page says about the services that our packages ask for, and about the algorithms that Blood's own layer does not have. One name in `main`, a package of its own for AWS-LC, and the functions with `_tls` stay as decided here.

An app writes one name in `provide` for all cryptography and TLS: `hyper_awslc.Live` for AWS-LC, or `hyper.Unaudited` for Blood's own code. The library never picks one by itself.

## What was decided

Our packages ask for the services `crypto.Crypto` and `tls.Tls` of Blood wherever these have the operation. So the choice of `main` reaches every signature, password hash and TLS connection.

- `hyper_awslc.Live` is one name for the four layers of `crypto.awslc` and `tls.awslc`. [[pkg/hyper_awslc/awslc.blood]] holds nothing else, because Blood can put several layers under one name.
- It is a package of its own. Blood checks a whole package, so as a part of `hyper` it would make every app allow C code, and no app could be built for musl.
- `hyper.Unaudited` in `pkg/hyper/crypto.blood` is the same for Blood's own layers. Its name says what it is, so nobody takes it by accident. Tests use it, because it needs no download in a package without `hyper_awslc`. Blood links the C code of a package into every program that lists it, so the examples need the archive for their tests too.
- The docs show `hyper_awslc.Live` first.

## What else was tried

Three other ways were compared.

- **The four layers in `main`,** as Blood shows it. It needs no package of ours. But each app writes four names that belong together, and lists four packages more. A program with only half of them compiles, when it uses only that half today.
- **One name in place of `std.sys.Host`,** with the four layers inside. The shortest `main` of all. But `http.Client.Host` also holds `std.sys.Host`, and Blood refuses a service that comes twice. So every app with an HTTP client would have to take it apart.
- **AWS-LC inside of `hyper`,** and nothing in `main`. Every app would allow C code and download the archive, also one that signs nothing. Blood also lets no library provide a C service.

## The HTTPS port has functions of its own

`run`, `run_live` and `run_sockets` have a twin with `_tls`. Each function names in `needs` what the app provides, as [[0004-each-way-to-serve-has-its-needs]] says, and most apps stand behind a proxy and have no certificate.

With one function, every app with `hyper.run` would provide a TLS layer that it does not use. `run` refuses a certificate at the start, and `run_tls` refuses to serve without one, so a wrong choice never ends in plain HTTP.

The command line is different: `hyper.cli.run` calls a server of any address, so it always needs `tls.Tls`.

## What Blood's own layer does not have

Blood's `crypto.Unaudited` answers `Unsupported` for RSA and ECDSA, because Blood wants no such code of its own there. `hyper.Unaudited` has to sign and check with every algorithm, for tests and for musl.

- The layer `pkg/hyper/unaudited/signatures.blood` goes around `crypto.Unaudited` and adds them from `pkg/tls`, which has this code for its certificates.
- So [[jose]] knows only the service, and no algorithm goes past the choice of `main`. An app with `hyper_awslc.Live` runs nothing of that layer.
- With `crypto.Unaudited` alone, or a layer that an app writes, a key with a missing algorithm is refused and the reason names the algorithm. Falling back to other code would take the choice away from `main`.
- To leave RSA out of `hyper.Unaudited` would delete the copied RSA code. But then a test of a sign-in with `RS256` would need the archive of AWS-LC, and an app for musl could have no such sign-in.

## What stays on Blood's code

The service has signatures, password hashes and encryption. What is no part of it runs on the code of Blood with every layer.

- We write no bindings of our own. They would be one more piece of unaudited C code, and ours to keep.
- Plain hashes, `ct_eq` and random numbers stay on `std`. They hold no key, or they come from the operating system.
- The first checks of a public key stay in [[pkg/hyper/jose/key.blood]], such as the size of a modulus and a point on its curve. So both layers refuse the same keys, and when the key is made.

## The warning is one line

The README, the landing page, the start of the docs, the page about cryptography, and the release notes say "Pre-alpha, not audited, not for production." No other page repeats it.

Long warnings took the attention from what each page is about.
