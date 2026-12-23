---
title: hyper-blood
description: Hyper for Blood - one API definition gives a server, OpenAPI, MCP tools, a CLI and typed clients
sidebar:
  label: Introduction
---

# hyper-blood

You write one API definition in Blood. It gives the server, an OpenAPI document with schemas, MCP tools, a CLI for the API, and typed clients.

Blood is a pre-alpha language and its cryptography is unaudited, so do not use this in production.

- [Install](guide/install.md): how to add it to a project
- [Coming from Hyper](guide/from-hyper.md): where each package of Hyper for Bun is
- [Define an API](guide/api.md): operations, parameters, schemas, failures and plugins
- [Typed clients](guide/clients.md): a client in TypeScript, Python, Go, Rust and Blood
- [Typed clients](guide/clients.md): a client in TypeScript and Python
- [Run a server](guide/server.md): the address, the limits, a clean stop, and what every answer carries
- [Store](guide/store.md): what plugins keep between requests
- [Rate limit](guide/rate-limit.md): how many requests a caller sends
- [Idempotency](guide/idempotency.md): a retry that runs once
- [Cache](guide/cache.md): answers from the store
- [Circuit breaker](guide/circuit.md): stop calling a service that fails
- [Cron](guide/cron.md): jobs that run at a time, in one of many processes
- [OpenAPI and JSON Schema](guide/openapi.md): the schemas from your types
- [llms.txt](guide/llms.md): the API in Markdown for language models
- [HTTP plugins](guide/http-plugins.md): CORS, security headers, files, a proxy, compression, health probes, logs, traces and metrics
- [Sign and verify tokens](guide/jose.md): JWT, JWS, JWK and JWKS
- [Sign-in with JWT](guide/jwt.md): the caller from a bearer token
- [Take the tokens of an OAuth provider](guide/oauth-api.md): protect an API, and tell clients where to sign in
- [Test an API](guide/testing.md): requests in memory, assertions, a check against the spec and a fuzzer
- [Command line](guide/cli.md): the commands of your app, and a CLI for your API
- [Sessions](guide/sessions.md): sign a person in with a cookie
- [API keys and passwords](guide/sign-in.md): callers with a key or with Basic authentication
- [Webhooks](guide/webhooks.md): check the signature of another service
- [Glossary](reference/glossary.md): the terms, one meaning each
