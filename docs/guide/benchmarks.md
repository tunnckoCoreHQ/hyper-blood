---
title: Benchmarks
description: hyper-blood against Hyper for Bun and against pkg/http alone, with the command that repeats it
---

# Benchmarks

This is the benchmark of Hyper itself, run on one laptop against Hyper on Bun, `hyper-blood`, and `pkg/http` of Blood alone. Each number is the median of 5 rounds, with the lowest and the highest round below it. The first four columns are requests per second.

| Server | Plaintext, 16 at once | JSON | JSON POST | Real world | p50 | p99 | Memory | Binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | **466k**<br />449k to 469k | **265k**<br />261k to 268k | **235k**<br />232k to 240k | **246k**<br />243k to 249k | **0.17 ms**<br />0.17 ms to 0.17 ms | **0.26 ms**<br />0.25 ms to 0.29 ms | 166 MB | 39.8 MB |
| `hyper.serve` | **3.61M**<br />3.40M to 3.70M | **273k**<br />270k to 279k | **273k**<br />270k to 274k | **272k**<br />268k to 273k | **0.17 ms**<br />0.16 ms to 0.17 ms | **0.26 ms**<br />0.25 ms to 0.26 ms | 34 MB | 3.3 MB |
| `hyper.run` | **114k**<br />112k to 116k | **101k**<br />97k to 103k | **101k**<br />97k to 105k | **101k**<br />98k to 104k | **0.27 ms**<br />0.27 ms to 0.27 ms | **0.73 ms**<br />0.68 ms to 1.47 ms | 57 MB | 3.3 MB |
| `hyper.run`, `quick` | **2.10M**<br />2.07M to 2.11M | **264k**<br />262k to 265k | **258k**<br />256k to 264k | **256k**<br />254k to 262k | **0.17 ms**<br />0.16 ms to 0.17 ms | **0.27 ms**<br />0.26 ms to 0.27 ms | 42 MB | 3.3 MB |
| `pkg/http` alone | **3.87M**<br />3.81M to 3.89M | **279k**<br />277k to 280k | **274k**<br />271k to 276k | **273k**<br />269k to 276k | **0.17 ms**<br />0.16 ms to 0.17 ms | **0.25 ms**<br />0.25 ms to 0.30 ms | 19 MB | 0.8 MB |

- **Plaintext** sends 16 requests at once on each connection. **Real world** is the mean of `GET /users/42?name=ada` and the JSON POST, as Hyper counts it.
- **p50 and p99** are the latency of `GET /json` while each server gets 6,000 requests per second. Under full load, a latency only says how long the queue is.
- **Memory** is for all 7 server processes together. **Binary** is the size of one program. The three rows of `hyper-blood` are modes of the same program.

## What it means

- **`hyper.serve` wins clearly only with pipelining.** It answers 7.7 times as many plaintext requests as Hyper. Without pipelining it is 3% faster for JSON, 16% for the POST and 11% in the real world, because the kernel takes most of the time of such a small request.
- **It needs less memory and disk.** 34 MB and not 166 MB for 7 servers, and a program of 3.3 MB and not 39.8 MB.
- **The latency is the same**, except for `hyper.run`.

## Where Blood loses

- **`hyper.run` is slower than Hyper on every route.** It answers 2.3 to 4.1 times fewer requests, and its p99 is 0.73 ms and not 0.26 ms. It hands each operation to a worker thread, so that a slow one does not hold up the others. For an operation that takes less than a microsecond, waking the worker and then the server costs many times more than the work. Pipelining does not help, because a connection waits for each worker before it goes on.
- **[`quick: true`](server.md#slow-operations) takes that back for one route.** Then `hyper.run` is as fast as Hyper for JSON, 10% faster for the POST, and 4.5 times as fast with pipelining. It stays behind `hyper.serve`, mostly because only that one uses `io_uring`.
- **`pkg/http` alone is the fastest.** `hyper-blood` costs up to 7% on top of it, for the checks and the context of a request.

## With the safe headers

Both libraries add safe headers to each answer by default. The benchmark of Hyper turns them off, and so does the table above. With them, on both sides:

| Server | Plaintext, 16 at once | JSON | JSON POST | Real world | p50 | p99 | Memory | Binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | **369k**<br />367k to 378k | **251k**<br />248k to 255k | **225k**<br />222k to 228k | **239k**<br />234k to 239k | **0.17 ms**<br />0.16 ms to 0.17 ms | **0.28 ms**<br />0.27 ms to 0.62 ms | 168 MB | 39.8 MB |
| `hyper.serve` | **3.15M**<br />3.12M to 3.18M | **274k**<br />273k to 274k | **267k**<br />265k to 269k | **266k**<br />264k to 268k | **0.17 ms**<br />0.15 ms to 0.17 ms | **0.26 ms**<br />0.25 ms to 0.26 ms | 35 MB | 3.3 MB |

## One server process

An app with `hyper.run` is usually one process and not seven. This is one process with 253 connections from 11 load processes:

| Server | Plaintext, 16 at once | JSON | JSON POST | Real world | p50 | p99 | Memory | Binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | **101k**<br />101k to 102k | **77k**<br />72k to 79k | **59k**<br />57k to 61k | **65k**<br />65k to 66k | **0.10 ms**<br />0.10 ms to 0.11 ms | **0.23 ms**<br />0.22 ms to 0.24 ms | 25 MB | 39.8 MB |
| `hyper.serve` | **956k**<br />937k to 994k | **85k**<br />83k to 86k | **83k**<br />82k to 85k | **82k**<br />82k to 84k | **0.12 ms**<br />0.12 ms to 0.13 ms | **0.23 ms**<br />0.22 ms to 0.23 ms | 6 MB | 3.3 MB |
| `hyper.run` | **53k**<br />53k to 55k | **55k**<br />55k to 56k | **56k**<br />54k to 57k | **56k**<br />55k to 57k | **0.14 ms**<br />0.13 ms to 0.15 ms | **0.29 ms**<br />0.27 ms to 0.31 ms | 9 MB | 3.3 MB |
| `hyper.run`, `quick` | **598k**<br />590k to 606k | **80k**<br />77k to 80k | **77k**<br />75k to 78k | **76k**<br />75k to 77k | **0.11 ms**<br />0.09 ms to 0.12 ms | **0.23 ms**<br />0.23 ms to 0.26 ms | 7 MB | 3.3 MB |
| `pkg/http` alone | **1.02M**<br />996k to 1.03M | **86k**<br />84k to 88k | **85k**<br />83k to 86k | **84k**<br />82k to 86k | **0.12 ms**<br />0.10 ms to 0.12 ms | **0.21 ms**<br />0.20 ms to 0.24 ms | 4 MB | 0.8 MB |

Here Hyper has the lowest p50, 0.02 ms below `hyper.serve`. `hyper.run` without `quick` stays the slowest, but it is closer: 5% behind Hyper for the POST and 29% for JSON.

## The cost of one request

The CPU time of the 7 servers for one request, with the kernel:

| Server | Plaintext, 16 at once | JSON | Path and query | JSON POST |
| --- | ---: | ---: | ---: | ---: |
| Hyper on Bun | 14.8 µs | 23.6 µs | 25.1 µs | 28.7 µs |
| `hyper.serve` | 1.9 µs | 21.9 µs | 23.4 µs | 23.0 µs |
| `hyper.run` | 81.5 µs | 87.7 µs | 86.5 µs | 86.7 µs |
| `hyper.run`, `quick` | 3.3 µs | 23.8 µs | 24.9 µs | 24.2 µs |
| `pkg/http` alone | 1.8 µs | 21.9 µs | 22.9 µs | 22.0 µs |

One request that is parsed, routed and answered in memory, without the kernel. The time is the fastest of 15 rounds of 100,000 requests:

| Server | Plaintext | JSON | Path and query | JSON POST |
| --- | ---: | ---: | ---: | ---: |
| `hyper-blood` | 307 ns | 378 ns | 753 ns | 556 ns |
| `pkg/http` alone | 241 ns | 278 ns | 554 ns | 389 ns |

## How it was measured

- **Machine:** AMD Ryzen 5 5625U, 6 cores with 12 threads, 13 GB of memory, Linux 6.18.33, on mains power. The servers and the load share it.
- **Versions:** Hyper `dd71a38` compiled by Bun 1.5.0, and Blood 0.0.19.
- **Load:** 7 server processes, 5 load processes and 255 connections, the defaults of Hyper for 12 threads. Each measurement takes 3 seconds after 1 second of warm-up. The load process is the one of Hyper, and the latency has its own.
- **Order:** the rows take turns, and each round goes through them the other way round.
- **Not the same work:** `hyper-blood` checks the media type and the fields of the POST, and always looks for headers that override the method. The route of Hyper takes any JSON.

A measurement starts only when other programs use less than 5% of the CPUs, and it is thrown away and repeated when they use more while it runs. That happened 50 times with 7 servers and 14 times with one. This is what other programs used right before and during the measurements that count, the highest of each round:

| Server | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | 2.9%, 4.4% | 3.7%, 4.9% | 3.3%, 4.3% | 2.5%, 4.0% | 1.9%, 3.2% |
| `hyper.serve` | 2.3%, 1.4% | 4.4%, 4.8% | 2.2%, 2.8% | 2.1%, 4.4% | 2.0%, 4.7% |
| `hyper.run` | 3.7%, 3.9% | 4.0%, 4.6% | 3.2%, 4.5% | 2.4%, 1.7% | 4.6%, 4.7% |
| `hyper.run`, `quick` | 2.4%, 4.9% | 2.2%, 1.8% | 3.7%, 4.6% | 2.9%, 4.6% | 2.0%, 3.0% |
| `pkg/http` alone | 2.1%, 1.6% | 2.9%, 4.8% | 1.9%, 3.8% | 2.4%, 3.5% | 2.7%, 1.4% |
| Hyper on Bun, safe headers | 3.6%, 2.9% | 2.9%, 4.1% | 3.3%, 2.8% | 2.3%, 4.4% | 3.1%, 3.0% |
| `hyper.serve`, safe headers | 3.6%, 3.1% | 1.7%, 1.6% | 2.8%, 3.8% | 2.1%, 1.8% | 2.7%, 3.1% |

With one server:

| Server | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | 4.1%, 3.8% | 1.8%, 2.3% | 4.6%, 4.6% | 2.9%, 3.3% | 2.0%, 1.1% |
| `hyper.serve` | 3.3%, 4.0% | 3.1%, 4.2% | 2.2%, 4.6% | 3.5%, 2.5% | 4.8%, 2.7% |
| `hyper.run` | 4.5%, 4.9% | 3.2%, 2.9% | 3.2%, 3.9% | 1.9%, 4.6% | 3.6%, 3.7% |
| `hyper.run`, `quick` | 4.7%, 4.0% | 2.8%, 4.2% | 3.7%, 4.4% | 2.7%, 1.6% | 4.7%, 2.4% |
| `pkg/http` alone | 2.5%, 1.1% | 1.7%, 4.6% | 3.0%, 2.7% | 1.7%, 5.0% | 1.9%, 3.4% |

Repeat it with a checkout of Hyper and the version of Bun that Hyper wants. The first command takes about 20 minutes on a quiet machine, and the second about 12:

```sh
nix develop -c bun bench/run.ts --hyper ~/repos/hyper
nix develop -c bun bench/run.ts --hyper ~/repos/hyper --servers 1 --rows hyper,serve,run,run-quick,http
```
