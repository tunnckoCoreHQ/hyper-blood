# Main names the cryptography

An app writes one name in `provide` for all cryptography and TLS: `hyper_awslc.Live` for AWS-LC, or `hyper.Unaudited` for Blood's own code. The library never picks one by itself.

## What was decided

Our packages ask for the services `crypto.Crypto` and `tls.Tls` of Blood wherever these have the operation. So the choice of `main` reaches every signature, password hash and TLS connection.

- `hyper_awslc.Live` is one name for the four layers of `crypto.awslc` and `tls.awslc`. [[pkg/hyper_awslc/awslc.blood]] holds nothing else, because Blood can put several layers under one name.
- It is a package of its own. Blood checks a whole package, so as a part of `hyper` it would make every app allow C code, and no app could be built for musl.
- `hyper.Unaudited` in [[pkg/hyper/unaudited.blood]] is the same for Blood's own layers. Its name says what it is, so nobody takes it by accident. Tests use it, because it needs no download in a package without `hyper_awslc`. Blood links the C code of a package into every program that lists it, so the examples need the archive for their tests too.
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

## What stays on Blood's own code

The service `crypto.Crypto` has HMAC, PBKDF2, Argon2, Ed25519 and AES-GCM, and no RSA and no ECDSA. So `RS256`, `PS256`, `ES256` and their longer forms stay on the code of Blood, also with AWS-LC.

- We write no bindings of our own. They would be one more piece of unaudited C code, and ours to keep.
- When Blood adds these operations, they belong in [[pkg/hyper/jose/signer.blood]] and [[pkg/hyper/jose/key.blood]].
- Plain hashes, `ct_eq` and random numbers stay on `std`. They hold no key, or they come from the operating system.

## The warnings stay

Blood says that its own bindings to AWS-LC are unaudited. So the docs say which operation runs where, and "do not use this in production" stays with every layer.
