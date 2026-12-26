---
description: Where each package of Hyper for Bun is in hyper-blood
---

# Coming from Hyper

[Hyper](https://hyperjs.ai) is a framework for Bun. hyper-blood follows it in behavior, and it is written for Blood. Three things are different everywhere:

- You write a `service` with routes, and layers answer it. There is no `app.get(..)`.
- A plugin is a layer. You use `hyper.cors` from the package, and copy nothing into your project.
- A plugin with a wrong config stops the program when it starts, and [says why](server.md#when-the-start-fails).

## Packages

| Hyper | Here |
| --- | --- |
| `core` | [`hyper`](api.md) |
| `cors`, `csp`, `etag`, `compress`, `timing`, `health` | [`hyper.cors`, `hyper.csp`, `hyper.etag`, `hyper.compress`, `hyper.timing`, `hyper.health`](http-plugins.md) |
| `static` | [`hyper.static_files`](http-plugins.md#static-files) |
| `msgpack` | [`hyper.msgpack`](http-plugins.md#messagepack) |
| `ip-filter` | [`hyper.ip_filter`](http-plugins.md#ip-filter) |
| `proxy` | [`hyper.proxy`](http-plugins.md#proxy) |
| `log` | [`hyper.log`](http-plugins.md#log) |
| `otel` | [`hyper_otel`](http-plugins.md#traces-and-metrics), a package of its own |
| `openapi`, `openapi-zod`, `openapi-valibot`, `openapi-arktype` | [`hyper.openapi`](openapi.md). The schemas come from your types, so there is one package |
| `llms-txt` | [`hyper.llms`](llms.md) |
| `client` | [`hyper.client`](clients.md) |
| `testing` | [`hyper.testing`](testing.md) |
| `auth-jwt` | [`hyper.jwt`](jwt.md) and [`hyper.jose`](jose.md) |
| `rate-limit` | [`hyper.rate_limit`](rate-limit.md), with a [store](store.md) |
| `idempotency` | [`hyper.idempotency`](idempotency.md), with a [store](store.md) |
| `cache` | [`hyper.cache`](cache.md), with a [store](store.md) |
| `circuit-breaker` | [`hyper.circuit`](circuit.md) |
| `cron` | [`hyper_cron`](cron.md), a package of its own |
| `session` | [`hyper.session`](sessions.md) |
| `api-key`, `basic-auth` | [`hyper.api_key`, `hyper.basic`](sign-in.md) |
| `webhook` | [`hyper.webhook`](webhooks.md) |
| `mcp`, `dev-mcp` | [`hyper.mcp`](mcp.md), and [`shelf mcp --dev`](mcp.md#tools-for-the-developer) for the developer of the app |
| `cli` | [`hyper.cli`](cli.md). It has no `add`, `diff` or `update`, because you copy nothing |
| `subscribe` | [`hyper.events` and `hyper.publish`](live.md), and [`hyper.Sockets`](sockets.md) for WebSockets. An operation that stays open is not an MCP tool or resource |
| `create-hyper` | None. `blood new` makes a project |
| `trpc` | None. tRPC shares TypeScript types between a server and a client, and Blood has none |
| `effect` | None. Effect brings typed errors and services to TypeScript, and Blood has both |
| `context-storage` | None. Blood gives a service to the code that names it in `needs`, so nothing travels in a hidden context |

## What behaves differently

- **Static files.** A route wins over a file with the same path. In Hyper the file wins.
- **Compression.** A request with a cookie or with basic auth gets no compression, unless the operation allows it. There is no brotli.
- **MessagePack.** The schema checks a MessagePack body too.
- **IP filter.** An unknown address is refused, also when there is only a `deny` list.
- **Proxy.** The whole answer is in memory before it goes to the caller, so event streams and WebSockets do not pass.
- **Logs.** The path of a matched route is written as its pattern, such as `/books/{id}`.
- **Metrics.** Prometheus reads them from `/metrics`. The SLO recorder of Hyper has no counterpart.
