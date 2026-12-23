# PKCE is required

The OAuth provider refuses every authorization request without PKCE and `S256`, also from a client with a secret. So it does without the OpenID certificate for the basic profile.

## What was decided

There is no setting that makes PKCE optional. OAuth 2.1 asks for it, and one rule for all clients leaves no weaker way for an attacker to choose.

- A stolen code is of no use without the verifier, which stays with the client.
- A client that does not use PKCE gets the error `invalid_request`, which says what is missing.

## What it costs

The test for the basic certificate of the OpenID Foundation sends most of its requests without PKCE, so the provider cannot pass it. The results are in [[oauth#The conformance suite]].

Old OpenID clients that cannot do PKCE do not work with the provider. A build with optional PKCE showed that nothing else in that test fails.
