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

## Strangers write under a word of their own

[[pkg/hyper/store/memory.blood]] drops entries by kind when it is full, and the kind is the first word of a key. A lost entry can open something: a session that the provider ended, or a proof that was used.

- `oauth-open` holds what anybody can start: sign-ins on their way, tickets, pushed requests and device codes.
- `oauth-count` holds the limits, and `oauth-client` the clients that registered themselves.
- `oauth-ended` holds the ends of sessions. `oauth-used` holds the tokens that work once.
- `oauth-dpop` holds the used proofs. A proof is written only after its token is accepted, so a stranger writes none.
- `oauth` holds the grants and the consents.

## The hash for EdDSA

OpenID Connect names no hash for the `at_hash` of an `EdDSA` token. [[pkg/hyper/oauth/pkce.blood]] uses SHA-512, the hash inside Ed25519, as other implementations do.

## A token that belongs to a key

The proofs of DPoP are in [[pkg/hyper/oauth/dpop.blood]], for the client, the API and a provider. A proof works once, so its `jti` goes into the store.

The plugin [[pkg/hyper/oauth/resource/dpop.blood]] stands apart from `Guard`, because only it needs a store. It also checks the token, and makes the caller. The order is the proof, the token, and then the store. Before that, a stranger with keys of their own could push used proofs out of a full store. `Dpop` answers for a token that it refuses, and the challenge of `Guard` still names the metadata of the API. A missing `Dpop` closes the API to such tokens, and never opens it.

A client repeats a request only for the error `use_dpop_nonce`. Every other error can mean that the code or the refresh token is used up.

## The client and its provider

The client asks [[pkg/hyper/oauth/client/link.blood]] for the metadata, a checked token, a DPoP proof and its own assertion. What was fetched, what is kept and the private keys are behind it, and no other function of the client takes a mutex.

`Login` provides the link for each request over the state that it holds. A bundle could hold the state in a layer of its own, but a bundle of Blood takes no arguments.

[[pkg/hyper/oauth/issuer.blood]] knows an issuer by its address, for the client and for an API. It finds the keys through the metadata, because each provider has them at another path.

## A refresh token works once

A provider that turns its refresh tokens takes a second use for theft, and ends the sign-in. So a new token is kept as soon as it is there, whatever happens to the request that got it.

- An ID token beside it needs the keys of the provider. When those cannot be reached, the tokens count and the ID token does not. The client still reads who it names, and refuses another person.
- One refresh has at most five answers to wait for, and the lock holds longer than all of them. A process that stands still for longer loses the lock, and then its own result still goes into its session.

## Both sides in one test

[[pkg/hyper/oauth/both_tests.blood]] lets the client sign in at the provider, in one process and with each way to prove the client. Every other test of a side uses answers that somebody wrote by hand, so the two could move apart without a failure.

## The API that takes tokens

The plugin [[pkg/hyper/oauth/resource/resource.blood]] does not use `hyper.jwt`, because it must accept opaque tokens too and name the metadata of RFC 9728 in its challenge.

- The type `at+jwt` is required by default. Without it, an ID token of the same issuer could open the API.
- A token with `cnf` needs the proof of its key. To take it as a bearer token would make a stolen one useful.
- An answer of an introspection gets the same checks of issuer, audience and time as a JWT. A provider that serves many APIs says `active` for a token of any of them.

## The sign-in

The plugin [[pkg/hyper/oauth/client/login.blood]] starts a session of `hyper.session` and keeps none of its own. It stands inside the session plugin, because the session is written after the answer.

- **The browser.** A `state` in the store belongs to the hash of a cookie. Without that, an attacker could send the link of their own sign-in to a victim, who then works in the attacker's account.
- **The verifier stays on the server.** The cookie holds only a random value, so a stolen cookie does not give the code away.
- **A posted answer.** Apple answers with a `POST` from its own site, which carries no `Lax` cookie. The route turns it into a `GET` of itself, so no cookie has to be `SameSite=None`.
- **The account.** `sub` is unique at one issuer only, so the default account starts with the name of the provider.

### One refresh

A provider that rotates refresh tokens takes a second use for theft and ends the grant. The first request takes [[store#The lock|the lock]] of the hash of the token, and the others wait for the result.

The result stays there for ten minutes. A request whose session was not written, because the operation failed with `500`, finds it and does not send the old token again.

### The end of a session from outside

A logout token names the session of the provider, and the app does not know which of its sessions that is. So the token leaves a mark with a time in the store, and a session that began before the mark is over.

## Proof against a real provider

The script [[pkg/hyper/oauth/testdata/oidc.ts]] runs `examples/oauth` against `oidc-provider`, which is certified by the OpenID Foundation. CI does not run it.

The script [[examples/oauth/run.sh]] with the word `check` runs the same app against our own provider in `examples/id`, over real sockets. It needs Bun, so CI does not run it either.

## The conformance suite

The suite of the OpenID Foundation, version 5.3.6, ran against both sides on one machine, with copies of `examples/oauth` and `examples/id` that have more scopes and claims. CI does not run it.

| Plan | Result |
| --- | --- |
| Provider, `config` | Passed |
| Provider, `basic` | 2 of 35 modules passed and one was skipped. The others send no PKCE, which the provider requires. |
| Client, `basic` | 13 of 14 modules passed. The suite skipped the one with an unsigned ID token, because the client refuses it. |

To see the rest of the provider, the `basic` plan also ran against a build where PKCE was optional. There 27 modules passed, one was skipped, and none failed.

- Four modules wait for a person who looks at a picture of the page: a new sign-in twice, and a wrong redirect address twice.
- Three gave a warning: no access token in a form, no `acr` in the ID token for `acr_values`, and no answer to the parameter `claims`.
