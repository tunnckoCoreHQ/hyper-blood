---
description: hyper-blood against Hyper for Bun and against pkg/http alone, with the command that repeats it
---

# Benchmarks

This is the benchmark of Hyper itself, run on one laptop against Hyper on Bun, `hyper-blood`, and `pkg/http` of Blood alone. Each number is the median of 5 rounds, with the lowest and the highest round below it. The first four columns are requests per second.

| Server | Plaintext, 16 at once | JSON | JSON POST | Real world | p50 | p99 | Memory | Binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | **459k**<br />446k to 468k | **265k**<br />256k to 271k | **239k**<br />228k to 248k | **250k**<br />240k to 255k | **0.17 ms**<br />0.15 ms to 0.17 ms | **0.27 ms**<br />0.26 ms to 0.34 ms | 164 MB | 39.8 MB |
| `hyper.serve` | **3.58M**<br />3.47M to 3.63M | **277k**<br />271k to 277k | **273k**<br />272k to 274k | **271k**<br />268k to 273k | **0.16 ms**<br />0.15 ms to 0.17 ms | **0.25 ms**<br />0.25 ms to 0.25 ms | 35 MB | 3.5 MB |
| `hyper.run` | **302k**<br />299k to 307k | **254k**<br />240k to 256k | **251k**<br />243k to 253k | **247k**<br />244k to 254k | **0.16 ms**<br />0.16 ms to 0.17 ms | **0.28 ms**<br />0.27 ms to 0.32 ms | 52 MB | 3.5 MB |
| `hyper.run`, `quick` | **2.12M**<br />2.04M to 2.14M | **265k**<br />260k to 265k | **263k**<br />256k to 265k | **262k**<br />254k to 263k | **0.16 ms**<br />0.14 ms to 0.17 ms | **0.25 ms**<br />0.24 ms to 0.28 ms | 38 MB | 3.5 MB |
| `pkg/http` alone | **3.80M**<br />3.72M to 3.81M | **274k**<br />271k to 280k | **275k**<br />271k to 277k | **273k**<br />272k to 276k | **0.16 ms**<br />0.16 ms to 0.17 ms | **0.25 ms**<br />0.24 ms to 0.27 ms | 20 MB | 0.9 MB |

- **Plaintext** sends 16 requests at once on each connection. **Real world** is the mean of `GET /users/42?name=ada` and the JSON POST, as Hyper counts it.
- **p50 and p99** are the latency of `GET /json` while each server gets 6,000 requests per second. Under full load, a latency only says how long the queue is.
- **Memory** is for all 7 server processes together. **Binary** is the size of one program. The three rows of `hyper-blood` are modes of the same program.

## What it means

- **`hyper.serve` wins clearly only with pipelining.** It answers 7.8 times as many plaintext requests as Hyper. Without pipelining it is 5% faster for JSON, 14% for the POST and 8% in the real world, because the kernel takes most of the time of such a small request.
- **It needs less memory and disk.** 35 MB and not 164 MB for 7 servers, and a program of 3.5 MB and not 39.8 MB.
- **`hyper.run` is about as fast as Hyper without pipelining**: 4% slower for JSON, 5% faster for the POST, and 1% slower in the real world. It still runs a slow operation on a worker, so that nobody else waits for it. [Slow operations](server.md#slow-operations) has the rules.
- **The latency is the same** for all of them.

## Where Blood loses

- **`hyper.run` is slower than Hyper with pipelining.** It answers 302k plaintext requests and not 459k. It answers one request of a connection at a time, so that a thread can take over the sockets between two of them.
- **`hyper.run` as one process is 12% slower for JSON** than Hyper, and 13% faster for the POST.
- **[`quick: true`](server.md#slow-operations) takes that back for one route.** Then `hyper.run` is as fast as Hyper for JSON, 10% faster for the POST, and 4.6 times as fast with pipelining. But it is a promise that the operation never waits. It stays behind `hyper.serve`, mostly because only that one uses `io_uring`.
- **`pkg/http` alone is the fastest.** With pipelining, `hyper-blood` answers 6% fewer requests, because of the checks and the context of a request. Without it, the two are equal within 1%.

## With the safe headers

Both libraries add safe headers to each answer by default. The benchmark of Hyper turns them off, and so does the table above. With them, on both sides:

| Server | Plaintext, 16 at once | JSON | JSON POST | Real world | p50 | p99 | Memory | Binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | **374k**<br />368k to 384k | **252k**<br />251k to 254k | **228k**<br />224k to 228k | **237k**<br />236k to 241k | **0.15 ms**<br />0.14 ms to 0.16 ms | **0.27 ms**<br />0.24 ms to 0.27 ms | 166 MB | 39.8 MB |
| `hyper.serve` | **3.00M**<br />2.97M to 3.13M | **273k**<br />267k to 275k | **266k**<br />264k to 270k | **264k**<br />262k to 267k | **0.16 ms**<br />0.15 ms to 0.17 ms | **0.26 ms**<br />0.25 ms to 1.17 ms | 37 MB | 3.5 MB |

## One server process

An app with `hyper.run` is usually one process and not seven. This is one process with 253 connections from 11 load processes:

| Server | Plaintext, 16 at once | JSON | JSON POST | Real world | p50 | p99 | Memory | Binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | **103k**<br />102k to 104k | **78k**<br />76k to 79k | **61k**<br />60k to 63k | **67k**<br />66k to 68k | **0.10 ms**<br />0.08 ms to 0.12 ms | **0.25 ms**<br />0.19 ms to 0.27 ms | 24 MB | 39.8 MB |
| `hyper.serve` | **942k**<br />938k to 957k | **86k**<br />83k to 113k | **84k**<br />82k to 84k | **83k**<br />82k to 84k | **0.11 ms**<br />0.11 ms to 0.12 ms | **0.22 ms**<br />0.21 ms to 0.25 ms | 6 MB | 3.5 MB |
| `hyper.run` | **70k**<br />69k to 72k | **69k**<br />67k to 70k | **69k**<br />66k to 70k | **68k**<br />66k to 69k | **0.13 ms**<br />0.12 ms to 0.13 ms | **0.25 ms**<br />0.24 ms to 0.27 ms | 8 MB | 3.5 MB |
| `hyper.run`, `quick` | **600k**<br />590k to 609k | **79k**<br />77k to 80k | **77k**<br />76k to 78k | **77k**<br />76k to 77k | **0.10 ms**<br />0.09 ms to 0.10 ms | **0.22 ms**<br />0.21 ms to 0.23 ms | 6 MB | 3.5 MB |
| `pkg/http` alone | **1.05M**<br />1.01M to 1.08M | **87k**<br />85k to 88k | **85k**<br />84k to 86k | **84k**<br />83k to 85k | **0.11 ms**<br />0.09 ms to 0.12 ms | **0.21 ms**<br />0.20 ms to 0.22 ms | 4 MB | 0.9 MB |

Here `hyper.run` without `quick` needs 2 to 3 µs more CPU time for a request than `hyper.serve`, and that is why it is the slowest for JSON. The highest round of `hyper.serve` for JSON is far above its other four.

## The cost of one request

The CPU time of the 7 servers for one request, with the kernel:

| Server | Plaintext, 16 at once | JSON | Path and query | JSON POST |
| --- | ---: | ---: | ---: | ---: |
| Hyper on Bun | 14.7 µs | 23.2 µs | 25.0 µs | 28.6 µs |
| `hyper.serve` | 1.9 µs | 22.1 µs | 23.7 µs | 22.8 µs |
| `hyper.run` | 22.9 µs | 26.1 µs | 26.9 µs | 26.5 µs |
| `hyper.run`, `quick` | 3.2 µs | 23.1 µs | 24.2 µs | 24.0 µs |
| `pkg/http` alone | 1.7 µs | 21.4 µs | 22.6 µs | 21.7 µs |

One request that is parsed, routed and answered in memory, without the kernel. The time is the fastest of 15 rounds of 100,000 requests:

| Server | Plaintext | JSON | Path and query | JSON POST |
| --- | ---: | ---: | ---: | ---: |
| `hyper-blood` | 346 ns | 368 ns | 782 ns | 565 ns |
| `pkg/http` alone | 233 ns | 280 ns | 541 ns | 366 ns |

## How it was measured

- **Machine:** AMD Ryzen 5 5625U, 6 cores with 12 threads, 13 GB of memory, Linux 6.18.33, on mains power. The servers and the load share it. The kernel uses `hpet` as its clock there, so every look at the clock is a system call.
- **Versions:** Hyper `dd71a38` compiled by Bun 1.5.0, and Blood 0.0.22.
- **Load:** 7 server processes, 5 load processes and 255 connections, the defaults of Hyper for 12 threads. Each measurement takes 3 seconds after 1 second of warm-up. The load process is the one of Hyper, and the latency has its own.
- **Order:** the rows take turns, and each round goes through them the other way round.
- **Not the same work:** `hyper-blood` checks the media type and the fields of the POST, and always looks for headers that override the method. The route of Hyper takes any JSON.

A measurement starts only when other programs use less than 5% of the CPUs, and it is thrown away and repeated when they use more while it runs. That happened 76 times with 7 servers and 8 times with one. This is what other programs used right before and during the measurements that count, the highest of each round:

| Server | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | 4.7%, 3.6% | 3.7%, 4.7% | 2.5%, 3.8% | 4.6%, 4.8% | 4.2%, 4.7% |
| `hyper.serve` | 3.7%, 3.5% | 4.1%, 4.8% | 3.1%, 2.5% | 4.7%, 4.3% | 3.6%, 4.5% |
| `hyper.run` | 4.6%, 5.0% | 3.0%, 4.2% | 4.8%, 3.5% | 4.7%, 4.9% | 2.3%, 4.0% |
| `hyper.run`, `quick` | 4.5%, 3.5% | 3.7%, 4.3% | 2.7%, 4.6% | 2.8%, 4.9% | 1.8%, 4.3% |
| `pkg/http` alone | 3.7%, 4.6% | 4.5%, 4.0% | 2.7%, 4.8% | 2.4%, 3.9% | 1.8%, 3.5% |
| Hyper on Bun, safe headers | 4.6%, 3.0% | 4.1%, 5.0% | 3.7%, 3.8% | 2.2%, 4.6% | 2.1%, 2.6% |
| `hyper.serve`, safe headers | 4.4%, 4.5% | 2.2%, 3.7% | 4.5%, 4.8% | 2.9%, 4.9% | 2.2%, 3.8% |

With one server:

| Server | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hyper on Bun | 3.9%, 3.6% | 2.9%, 1.1% | 4.0%, 3.4% | 3.1%, 4.5% | 1.8%, 3.8% |
| `hyper.serve` | 2.4%, 4.0% | 3.7%, 2.8% | 2.1%, 1.5% | 3.9%, 3.7% | 2.9%, 3.7% |
| `hyper.run` | 3.3%, 2.6% | 4.8%, 4.1% | 3.1%, 3.9% | 2.1%, 2.9% | 2.4%, 3.3% |
| `hyper.run`, `quick` | 2.0%, 1.5% | 2.2%, 4.1% | 2.0%, 4.9% | 2.6%, 2.9% | 2.5%, 1.1% |
| `pkg/http` alone | 2.7%, 4.7% | 2.5%, 4.3% | 3.1%, 3.8% | 3.8%, 3.8% | 3.4%, 3.9% |

Repeat it with a checkout of Hyper and the version of Bun that Hyper wants. The first command takes about 20 minutes on a quiet machine, and the second about 10:

```sh
nix develop -c bun bench/run.ts --hyper ~/repos/hyper
nix develop -c bun bench/run.ts --hyper ~/repos/hyper --servers 1 --rows hyper,serve,run,run-quick,http
```
