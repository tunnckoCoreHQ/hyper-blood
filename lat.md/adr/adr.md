# Decisions

Each page in this folder records one decision that is hard to reverse, with the reason for it. Read the decision before you change what it decided.

A page is `NNNN-<slug>.md`, and this page lists it with one line. A decision that changed stays in the folder, and its page names the decision that replaced it.

- [[0001-one-derived-definition]]: why one derive writes the server and the spec, and why the outputs read a value
- [[0002-pkce-is-required]]: why no client may leave PKCE out, and why there is no basic OpenID certificate
- [[0003-a-child-serves]]: why the server runs in a child process, and why there is one child by default
- [[0004-each-way-to-serve-has-its-needs]]: why there are several functions that serve, and not one with options
- [[0005-plugins-meet-in-the-spec]]: why a plugin tells the spec what it needs, and never looks at another plugin
- [[0006-main-names-the-cryptography]]: why an app writes one name for AWS-LC or for Blood's own cryptography, and what Blood's own layer does not have
- [[0007-more-algorithms-go-around-the-service]]: how post-quantum tokens came from noble-blood without a second service. Replaced by the next one
- [[0008-noble-blood-has-the-cryptography]]: why Hyper has no cryptography of its own, why there is no RSA without C code, and how a token is signed
