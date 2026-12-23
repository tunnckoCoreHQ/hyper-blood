# OAuth

The folder `pkg/hyper/oauth` holds what a client and a provider of OAuth 2.1 and OpenID Connect share. Each side has a folder of its own below it, and neither calls the other.

## One reader for each input

Two readers of the same text can disagree, and an attacker uses the difference. So [[pkg/hyper/oauth/params.blood]] is the only reader of a query or a form, and [[pkg/hyper/oauth/url.blood]] the only judge of an address.

- A parameter that comes twice is refused, except the names that a caller lists.
- An address with a character that browsers and servers read differently is refused, not repaired.
- A place to return to is a path of the app. A full address there is an open redirect.

## The client proves itself in one way

A request with two kinds of client credentials is refused, as RFC 6749 section 2.3 asks. [[pkg/hyper/oauth/client_auth.blood]] says what a request claims, and the provider still has to check it.

The audience of an assertion is the issuer and not the token endpoint. With the endpoint, a provider that lies about its address could use the assertion at another one.

## The hash for EdDSA

OpenID Connect names no hash for the `at_hash` of an `EdDSA` token. [[pkg/hyper/oauth/pkce.blood]] uses SHA-512, the hash inside Ed25519, as other implementations do.
