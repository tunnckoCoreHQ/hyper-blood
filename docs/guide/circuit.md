---
title: Circuit breaker
description: Stop calling a service that fails, so that it can recover
---

# Circuit breaker

When a service that your operations need is down, each call waits and fails, and the calls keep it down. `hyper.circuit` counts the failures. After too many, it answers `503` with `Retry-After` at once, without the operation.

```rust
@hyper.post(path: "/pay")
@hyper.meta(circuit: "bank")
fn pay(order: Order) -> Receipt fails { BankDown }
```

```rust
provide {
    std.sys.Host
    hyper.store.Memory(1024 * 1024)
    PaymentsLive
    Payments.App
    hyper.circuit.Plugin(hyper.circuit.Config { failures: 5, window: "1m", cooldown: "30s" })
} { hyper.serve(8080)? }
```

Operations with the same name share a breaker, and so do all processes on one [store](store.md).

| Field | Default | What it does |
| --- | --- | --- |
| `failures` | `5` | This many failures in `window` open the breaker |
| `window` | `"1m"` | The time in which failures count together. It starts with the first one |
| `cooldown` | `"30s"` | How long it stays open before one call may try again |
| `successes` | `1` | How many tries in a row must work before it closes |

An answer with `500` or more is a failure. A `4xx` is a mistake of the caller and does not count.

## Around one call

`hyper.circuit.run` guards a part of an operation. Every failure of the block counts:

```rust
fn rate() -> f64 needs { hyper.store.Store, std.sys.Clock } fails { hyper.BadConfig, hyper.circuit.Open, BankDown } {
    let times = hyper.circuit.Config.check(hyper.circuit.Config {})?
    hyper.circuit.run(times, "rates") { fetch_rate("EUR")? }?
}
```

An open breaker fails with `hyper.circuit.Open`, which an operation can name in its `fails`. `hyper.circuit.trip(times, "rates")` opens a breaker and `hyper.circuit.reset("rates")` closes it.

## When the store is down

Every call runs. A breaker protects the service behind it, and refuses nobody for a reason of its own.
