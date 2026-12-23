---
title: Benchmarks
description: hyper-blood against Hyper for Bun and against pkg/http alone, with the command that repeats it
---

# Benchmarks

This is the benchmark of Hyper itself, run on one laptop against Hyper, `hyper-blood` and `pkg/http` alone. The last one shows what `hyper-blood` costs on top of the HTTP package of Blood.

- **Pipelined plaintext:** `hyper-blood` answers about 8 times as many requests as Hyper.
- **One request at a time:** the difference to Hyper is small, 2% to 17%. The kernel takes most of the time of such a small request.
- **Memory:** 7 servers of `hyper-blood` use 25 MB together, and 7 servers of Hyper use 217 MB.
- **Where `hyper-blood` loses:** `pkg/http` alone is faster on every route. And `hyper.run`, which hands each operation to another thread, is slower than Hyper for operations this small.

## Requests per second

The median of 5 rounds. The range is the slowest and the fastest round. "Safe headers" is the default of both libraries. The benchmark of Hyper turns them off, so the other rows are without them.

### `GET /plaintext`, 16 requests at once on each connection

| Server | Requests per second | Range | Server CPU per request |
| --- | ---: | ---: | ---: |
| Hyper | 438.8k | 388.8k to 464.6k | 14.98 µs |
| Hyper, safe headers | 371.4k | 361.7k to 381.8k | 18.41 µs |
| hyper-blood | 3474.1k | 3296.2k to 3549.4k | 1.95 µs |
| hyper-blood, safe headers | 2996.6k | 2759.3k to 3067.5k | 2.25 µs |
| `pkg/http` alone | 3708.0k | 3419.5k to 3819.9k | 1.79 µs |

### `GET /json`

| Server | Requests per second | Range | Server CPU per request |
| --- | ---: | ---: | ---: |
| Hyper | 256.8k | 227.4k to 266.3k | 23.66 µs |
| Hyper, safe headers | 251.1k | 249.0k to 253.4k | 25.96 µs |
| hyper-blood | 268.6k | 210.4k to 275.7k | 22.26 µs |
| hyper-blood, safe headers | 269.3k | 259.3k to 272.3k | 22.55 µs |
| `pkg/http` alone | 273.9k | 262.8k to 277.0k | 21.98 µs |

### `GET /users/42?name=ada`

| Server | Requests per second | Range | Server CPU per request |
| --- | ---: | ---: | ---: |
| Hyper | 253.6k | 252.7k to 259.6k | 25.12 µs |
| Hyper, safe headers | 240.8k | 237.1k to 248.6k | 26.84 µs |
| hyper-blood | 257.6k | 162.0k to 266.8k | 23.18 µs |
| hyper-blood, safe headers | 264.4k | 257.8k to 265.6k | 23.94 µs |
| `pkg/http` alone | 270.6k | 257.5k to 273.4k | 22.65 µs |

### `POST /users` with JSON

| Server | Requests per second | Range | Server CPU per request |
| --- | ---: | ---: | ---: |
| Hyper | 221.0k | 217.8k to 241.9k | 28.52 µs |
| Hyper, safe headers | 207.4k | 195.4k to 227.2k | 31.12 µs |
| hyper-blood | 259.6k | 138.8k to 265.3k | 23.04 µs |
| hyper-blood, safe headers | 263.8k | 258.1k to 266.5k | 23.49 µs |
| `pkg/http` alone | 270.2k | 253.0k to 275.4k | 21.88 µs |

The rows of `hyper-blood` without pipelining are closer together than their ranges, so their order says nothing.

## Memory

The memory of all 7 servers together, after the load.

| Server | RSS |
| --- | ---: |
| Hyper | 217.4 MB |
| Hyper, safe headers | 211.9 MB |
| hyper-blood | 24.6 MB |
| hyper-blood, safe headers | 26.1 MB |
| `pkg/http` alone | 19.0 MB |

## The cost of hyper-blood

One request that is parsed, routed and answered in memory, without a socket. The time is the fastest of 15 rounds of 100,000 requests.

| Server | plaintext | json | params | post |
| --- | ---: | ---: | ---: | ---: |
| `pkg/http` alone | 233 ns | 273 ns | 526 ns | 361 ns |
| hyper-blood | 373 ns | 406 ns | 839 ns | 704 ns |
| hyper-blood, safe headers | 403 ns | 448 ns | 871 ns | 728 ns |

The rows do not do the same work. `hyper-blood` also looks for headers that override the method. Hyper does that only with its safe headers. On `POST`, `hyper-blood` checks the media type and the fields of the body, and the route of Hyper takes any JSON.

## hyper.run

`hyper.run` runs the operations on 8 threads, so a slow one does not hold up the others. A fast one pays for that, because each request goes to another thread and back. These numbers come from one short round of 2 seconds:

| Route | `hyper.serve` | `hyper.run` |
| --- | ---: | ---: |
| `GET /plaintext`, 16 at once | 3396k | 137k |
| `GET /json` | 277k | 86k |
| `GET /users/42?name=ada` | 264k | 96k |
| `POST /users` | 263k | 96k |

With `workers: 0`, `hyper.run` answers on one thread like `hyper.serve`.

## How it was measured

- **Machine:** AMD Ryzen 5 5625U, 6 cores and 12 threads, 13 GB of memory, Linux 6.18.33. Servers and load share it.
- **Versions:** Hyper `dd71a38` compiled by Bun 1.5.0, Blood 0.0.19, `hyper-blood` `e9e78e5`.
- **Load:** 7 server processes with one thread each, 5 load processes and 255 connections, for 3 seconds after 1 second of warm-up. The load comes from Hyper's own script.
- **Server:** `hyper.serve`, which answers on one thread.
- **Noise:** other programs were also working on the laptop. Each server started only when they used less than 8% of the CPUs, but some rounds still got slower on the way. That is where the low ends of three ranges come from.

Repeat it with a checkout of Hyper and the version of Bun that Hyper wants:

```sh
nix develop -c bun bench/run.ts --hyper ~/repos/hyper
```

It takes about 12 minutes. `--rounds 1` gives a quick look, and `--rows hyper,blood` picks servers.
