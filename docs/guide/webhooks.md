---
description: Check the signature of a request from another service, and sign your own
---

# Webhooks

An operation names the source that may call it. The plugin checks the signature over the exact bytes of the body, before the body is read as JSON.

Do not use this in production. Nobody has audited this package, nor the code of Blood under it. The page [Cryptography](cryptography.md#what-runs-where) says what AWS-LC runs and what it does not.

```rust
@hyper.post(path: "/hooks/stripe", auth: true)
@hyper.meta(webhook: "stripe")
fn paid(event: Event)
```

```rust
let stripe = hyper.webhook.Source { name: "stripe", scheme: .Stripe, secrets: [secret] }
provide {
    std.sys.Host, hyper_awslc.Live, hyper.store.Memory(1024 * 1024), HooksLive, Hooks.App,
    hyper.webhook.Webhooks([stripe]),
} { hyper.serve(8080)? }
```

The source becomes the caller, so with `auth: true` the operation stays closed when the plugin is forgotten.

| Scheme | Headers | Signs a time |
| --- | --- | --- |
| `.Standard` | `webhook-id`, `webhook-timestamp`, `webhook-signature`, or the same with `svix-` | yes, and an id |
| `.Stripe` | `Stripe-Signature` | yes |
| `.Slack` | `X-Slack-Signature`, `X-Slack-Request-Timestamp` | yes |
| `.GitHub` | `X-Hub-Signature-256` | no |
| `.Hmac { header, prefix, sha512, base64 }` | the one that you name | no |

- Several `secrets` work at the same time, so you can replace one without a gap.
- A time may be off by 5 minutes, both ways. `tolerance_s` changes it.
- The app does not start with a secret shorter than 16 bytes (24 for `.Standard`), or when an operation names a source that is not there or takes no body.

A refused request gets `401` with the code `missing_signature`, `invalid_signature`, `invalid_timestamp` or `timestamp_expired`.

## The same delivery twice

A delivery runs once. A second one gets `200` with no body when the first went well, and `409` while the first still runs. After an answer that is not `2xx`, the sender may try again.

`.Standard` knows a delivery by its signed id. The others know it by the body, with the time when there is one. Two events of `.GitHub` or `.Hmac` with the same bytes within a day therefore count as one. `once: false` turns this off, and `remember_ms` changes the day.

The id and the time are in `ctx` as `webhook.id` and `webhook.timestamp`. A sender of `.Stripe` or `.Slack` signs a retry with a new time, so use the id in the event when a retry must not run again.

When the store is down, the answer is `503`, and the sender tries again. When it dies while your operation runs, the sender still gets your answer.

An operation has 5 minutes. After that, a second delivery runs it again.

## Sign your own

`hyper.webhook.sign(source, id, now_s, body)` gives the headers for a request that you send. `hyper.webhook.verify` checks them outside a server.
