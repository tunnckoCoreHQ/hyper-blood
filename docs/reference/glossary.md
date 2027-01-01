---
description: The terms of hyper-blood, one meaning each
---

# Glossary

This glossary owns the terms of hyper-blood. Use one term for one concept, and repeat it. The file `GLOSSARY.md` in the root is a link to this page.

## Language

**API**:
A Blood `service` with `@derive(hyper.Api)`.
_Avoid_: Router, controller

**Operation**:
One function of an API, with its route.
_Avoid_: Handler, endpoint function

**Tool**:
An operation that models can call over MCP, with `tool: true`.
_Avoid_: Function, action

**Spec**:
The value `hyper.Spec` that describes the APIs of an app. Every output reads it.
_Avoid_: Contract, manifest

**Output**:
Something made from the spec: the OpenAPI document, the MCP tools, the CLI or a client.
_Avoid_: Projection, target

**App**:
The service `hyper.App`: a spec, routes, and the function that answers a request.
_Avoid_: Server

**Worker**:
A thread that runs operations. One thread at a time has the sockets, and on a port it runs the fast operations too.
_Avoid_: Job, task, process

**Trap**:
The end of a process because of a broken operation, such as an index out of range. No code can catch it.
_Avoid_: Panic, crash, exception

**Supervisor**:
The process that starts the children and starts one again after a trap. It serves nothing.
_Avoid_: Master, watchdog

**Child**:
A process that the supervisor starts, which runs the server.
_Avoid_: Worker, instance

**Plugin**:
A layer that wraps an app and is itself an app.
_Avoid_: Middleware, component

**Store**:
The service `hyper.store.Store`, which holds text under a key for a time.
_Avoid_: Cache, database

**Ticket**:
A value in the store under a secret that works once.
_Avoid_: Token, nonce

**Lock**:
What one run holds in the store while the others wait or get its result.
_Avoid_: Lease, mutex, claim

**Caller**:
Who sends the request, as a `hyper.Principal`. An auth plugin finds it out.
_Avoid_: User, identity

**Challenge**:
What a refusal says about one way to sign in, in the header `WWW-Authenticate`. An auth plugin adds its own to the spec.
_Avoid_: Auth header, realm

**Failure**:
An error type that an operation may answer with, with its status and code.
_Avoid_: Exception

**Issue**:
One broken rule in the input: a path, a code and a message.
_Avoid_: Validation error

**Key**:
What verifies tokens of one algorithm.
_Avoid_: Verifier, certificate

**Signer**:
What signs tokens with one algorithm. It holds a secret, and the program must wipe it.
_Avoid_: Private key, issuer

**Issuer**:
The server that signs the tokens, by its address. Its metadata names its keys and its endpoints.
_Avoid_: Identity provider, authority

**Key set**:
The keys of one issuer, as in a JWKS document.
_Avoid_: Key ring, key store

**Claim**:
One member of the JSON that a token signs.
_Avoid_: Field, attribute

**Session**:
What the store knows about one signed-in browser or visitor, under the hash of the id in its cookie.
_Avoid_: Login, token

**Passkey**:
A key in a device of a person, which signs them in at one domain.
_Avoid_: Credential, security key, token

**Provider**:
The server that signs a person in and issues tokens, with OAuth or OpenID Connect.
_Avoid_: Identity provider, authorization server

**Grant**:
One sign-in of one person at one client, with every token that comes from it.
_Avoid_: Authorization, token family

**Resource**:
An API that an access token is for, named by its URL.
_Avoid_: Audience, scope

**Stable release**:
A version with the tag `v<version>`.
_Avoid_: Production release, latest

**Nightly**:
The last commit of `master`.
_Avoid_: Canary, snapshot
