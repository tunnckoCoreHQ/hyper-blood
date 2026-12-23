---
title: Idempotency
description: A request that is sent again gets the first answer, and the operation runs once
---

# Idempotency

A client that gets no answer does not know whether its payment went through. With `hyper.idempotency` it sends the same request again with the same `Idempotency-Key`, and the operation still runs once.

```rust
provide {
    std.sys.Host
    hyper.store.Sqlite("app.db")
    PaymentsLive
    Payments.App
    hyper.idempotency.Plugin(hyper.idempotency.Config {})
} { hyper.serve(8080)? }
```

It works for `POST`, `PUT`, `PATCH` and `DELETE`, when the request has the header. An operation can say more:

| Attribute | What it does |
| --- | --- |
| `@hyper.meta(idempotency: "required")` | A request without the header gets `400` |
| `@hyper.meta(idempotency: "off")` | The header does nothing |

## The answers

| Status | When |
| --- | --- |
| The first one, with `Idempotent-Replayed: true` | The same request again |
| `409` with `Retry-After` | The first request still runs |
| `422` | The same key with another body, content type or header parameter |
| `503` | The store is down. The operation did not run |

A key belongs to its caller, method and URL. The caller is the subject, else the credentials in the request. Put the plugin before the auth plugin in `provide`, so that the auth plugin runs first.

An answer with `401`, `403`, `408`, `409`, `425`, `429` or `500` and more is not kept, so a retry runs the operation again. A replayed answer has no `Set-Cookie`.

## The times

| Field | Default | What it does |
| --- | --- | --- |
| `keep` | `"1d"` | How long an answer is kept |
| `lock` | `"5m"` | How long a key stays taken when the process dies in the middle |

`lock` must be longer than your slowest operation. The plugin does not renew it, so after that time a retry runs the operation a second time.

When the store fails after the operation ran, the client gets its answer, and a retry gets `409` until `lock` ends. After that it runs again.

`hyper.store.Memory` drops old entries when it is full, also the ones of this plugin. Use SQLite or Redis for payments.
