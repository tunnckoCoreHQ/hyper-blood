# Overview

Hyper for Blood: one API definition gives a server, OpenAPI, MCP tools, a CLI and typed clients. It follows Hyper for Bun in behavior, and Blood in design.

## The parts

The folder `site` builds the landing page and the docs from `docs`. The other parts are what the repo ships.

| Part | What it is |
| --- | --- |
| `pkg/hyper` | The library. The core at the top level, and one folder for each plugin and output. |
| `pkg/hyper_otel` | Traces and metrics, in a package of its own so that an app without them does not fetch OpenTelemetry. |
| `examples` | Small apps that run, with their tests. |
| `docs` | The documents for users and their agents. |
| `site` | The site, which publishes `docs` under `/docs`. |

## The core

The core is small, and every output and plugin reads it. The decision is in [[0001-one-derived-definition]].

- [[pkg/hyper/schema.blood]] is the wire type of a value: its codec, its description and its checks.
- [[pkg/hyper/api.blood]] is the definition of an API, and [[pkg/hyper/derive_api.blood]] writes the code for it.
- [[pkg/hyper/spec.blood]] is the description that the outputs read.
- [[pkg/hyper/app.blood]] is the context of a request, the service that plugins wrap, and the bridge to `pkg/http`.
- [[pkg/hyper/problem.blood]] is every error on the wire.
- [[pkg/hyper/validate.blood]] checks a JSON value against a description. The codec stops at the first problem, so the answer to a body that does not decode comes from here.
- [[pkg/hyper/client_ip.blood]] is the address of the caller.
- [[pkg/hyper/env.blood]] reads the configuration of an app from the environment.
- [[pkg/hyper/reply.blood]] is what holds for every answer. [[pkg/hyper/server.blood]] listens and stops.
- [[pkg/hyper/live.blood]] keeps an answer open, for events and for a body in parts.
- [[pkg/hyper/socket.blood]] runs the WebSockets in a task beside the server, because a connection that `pkg/http` hands over leaves its loop.

### The address of the socket

The server of `pkg/http` does not tell an app who connected. The layer `PeerNet` therefore wraps the network of the server and notes the socket of each read and write.

This is sound because the server is one thread, and it reads or writes the socket of a request right before it answers that request. It is not sound for TLS, where the server can answer from bytes that it already holds. So the address stays unknown there.

Outside this repo, `pkg/hyper` gets only what its `caps` and the app both name, and Blood checks the whole package. Inside the workspace Blood does not check that, so a missing entry shows only in a project outside.

Blood refuses a library that provides `std.os.Libc` by itself, so the app grants it. Without that grant the address is unknown, and never a guess from a header.

### Two ways to serve

A port goes through `http.serve_with`, which uses `io_uring` on Linux. A Unix socket and answers that stay open go through `http.BoundServer`, because only that one has them.

The first way was about 1.7 times as fast as the `epoll` way with signal support in a rough measurement. It does not watch signals, so `hyper.run` looks for one every 100 ms.

## Limits of Blood

Blood is pre-alpha, and some of its limits shape this library.

- A runtime trap ends the process. No plugin can catch it, so input goes through checked operations only.
- A closure cannot be stored, so a plugin is a layer and not a function in a list.
- The cryptography is unaudited, and the README says so.
