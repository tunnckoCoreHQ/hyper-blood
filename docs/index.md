---
description: "A web framework for Blood. Write your API once. Get the rest: the server, OpenAPI, MCP tools, a CLI and typed clients"
sidebar:
  label: Introduction
---

# hyper-blood

**A web framework for Blood.** Write your API once. Get the rest: the server, an OpenAPI document with schemas, MCP tools, a CLI for the API, and typed clients.

Do not use this in production. Blood is a pre-alpha language. Much of [the cryptography](guide/cryptography.md) can run on AWS-LC, but RSA, ECDSA and the code between are Blood's own, and nobody has audited them.

## Start

- [Install](guide/install.md): how to add it to a project
- [Define an API](guide/api.md): operations, parameters, schemas, failures and plugins
- [Run a server](guide/server.md): the address, the limits, a clean stop, and what every answer carries
- [Cryptography and TLS](guide/cryptography.md): which code signs and speaks TLS, and how `main` chooses it
- [Configuration](guide/config.md): a typed configuration, checked once when the app starts
- [Test an API](guide/testing.md): requests in memory, assertions, a check against the spec and a fuzzer
- [Benchmarks](guide/benchmarks.md): the speed, the latency and the memory against Hyper on Bun
- [Coming from Hyper](guide/from-hyper.md): where each package of Hyper for Bun is

## What one definition gives

- [OpenAPI and JSON Schema](guide/openapi.md): the document, a docs page and the schemas
- [MCP](guide/mcp.md): operations as tools for models, over HTTP and over standard input and output, and [a draft that a person merges](guide/mcp.md#let-a-person-have-the-last-word)
- [Typed clients](guide/clients.md): a client in the language of the caller
- [Command line](guide/cli.md): the commands of your app, and a CLI for your API
- [llms.txt](guide/llms.md): the API in Markdown for language models

## Who calls

- [Sessions](guide/sessions.md): sign a person in with a cookie, protected against other sites
- [Passkeys](guide/passkeys.md): sign in with a finger, a face or a PIN, and without a password
- [Sign in with a provider](guide/oauth-sign-in.md): Google, GitHub, Microsoft, Apple and any OpenID provider
- [Take the tokens of an OAuth provider](guide/oauth-api.md): protect an API, and tell clients where to sign in
- [OAuth and OpenID provider](guide/oauth-provider.md): let your app sign people in for other apps
- [Sign-in with JWT](guide/jwt.md): the caller from a bearer token
- [API keys and passwords](guide/sign-in.md): callers with a key or with Basic authentication
- [Webhooks](guide/webhooks.md): check the signature of another service
- [Sign and verify tokens](guide/jose.md): JWT, JWS, JWK and JWKS

## Plugins

- [HTTP plugins](guide/http-plugins.md): CORS, security headers, files, a proxy, compression, health probes, logs, traces and metrics
- [Events and streams](guide/live.md): server-sent events, and a body that is made while it is sent
- [WebSockets](guide/sockets.md): messages to one caller or to a room
- [Store](guide/store.md): what plugins keep between requests, and [your own data in a file](guide/store.md#keep-your-own-data-in-it)
- [Rate limit](guide/rate-limit.md): how many requests a caller sends
- [Idempotency](guide/idempotency.md): a retry that runs once
- [Cache](guide/cache.md): answers from the store
- [Circuit breaker](guide/circuit.md): stop calling a service that fails
- [Limit for each operation](guide/server.md#one-slow-kind-of-request): a slow one that cannot take every worker
- [Cron](guide/cron.md): jobs that run at a time, in one of many processes

## Terms

- [Glossary](reference/glossary.md): the terms, one meaning each
