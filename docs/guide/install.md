---
description: How to add Hyper to a Blood project
---

# Install

You need [Blood](https://blood-lang.org) 0.0.29 and Clang 16 or newer.

```sh
blood new shelf
cd shelf
```

Replace `package.blood` with this one. A package from outside gets nothing by default in Blood, so the file names each access:

```rust
Package {
    name: "shelf"
    version: "0.1.0"
    entry: "shelf.main"
    ffi: Ffi {}
    deps: [
        Dep {
            name: "hyper"
            source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.8.0", path: "pkg/hyper" }
            caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        }
        Dep {
            name: "hyper_awslc"
            source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.8.0", path: "pkg/hyper_awslc" }
            caps: [.Fs, .Random]
            allow_ffi: true
        }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "crypto", source: .Blood }
        Dep { name: "tls", source: .Blood, caps: [.Fs] }
    ]
    grants: [
        Grant { source: .Blood, via: ["hyper", "http", "schedule"], caps: [.Clock] }
        Grant { source: .Blood, via: ["hyper", "http", "tls.io"], caps: [.Fs, .Net] }
        Grant { source: .Blood, via: ["hyper_awslc", "crypto.awslc"], caps: [.Random], allow_ffi: true }
        Grant { source: .Blood, via: ["hyper_awslc", "tls.awslc"], caps: [.Fs, .Random], allow_ffi: true }
    ]
}
```

Then pin the exact versions in `package.lock`:

```sh
blood pkg lock
```

`blood pkg add github:tunnckoCoreHQ/hyper-blood --path pkg/hyper --tag v0.8.0` prints the same lines for a project that you already have. It changes no file, because each access needs your approval. Put the line after `manifest:` into `deps`, and the lines after `grants:` into `grants`.

Blood checks the whole package, so every app allows all that `hyper` can do. `.Env` is for [the configuration](config.md) and [the command line](cli.md), `.Stdio` for the command line and for [the reason of a failed start](server.md#when-the-start-fails), `.Process` for the signals that stop the server, and `.Scheduler` for the [workers](server.md#slow-operations). The package `hyper` has no C code.

The first two grants are for what Blood's `http` brings. The `Dep` lines for `http`, `crypto` and `tls` are for your own code: Blood refuses a name such as `http.Response` without them.

`hyper_awslc` brings [AWS-LC for the cryptography and TLS](cryptography.md), which is C code. The first build downloads it, and there is none for musl. To go without it, leave out the line `ffi: Ffi {}`, its `Dep` and its two grants, and write `hyper.Unaudited` where these pages write `hyper_awslc.Live`.

## The first run

Put the code of [`examples/shelf/main.blood`](https://github.com/tunnckoCoreHQ/hyper-blood/blob/master/examples/shelf/main.blood) into `main.blood`, then test it and start it:

```sh
blood test
blood run shelf.main -- serve
curl http://127.0.0.1:8080/books
```

## The packages beside it

What needs more rights is in a package of its own, so an app approves only what it uses:

| Package | What it has | What it needs |
| --- | --- | --- |
| `hyper_awslc` | [Cryptography and TLS from AWS-LC](cryptography.md) | C code of AWS, and a download |
| `hyper_peers` | [The address of the caller](api.md#the-address-of-the-caller) from the socket | The C library |
| `hyper_sqlite` | [The store in a SQLite file](store.md#sqlite) | Blood's `bsqlite` |
| `hyper_redis` | [The store in Redis](store.md#redis) | Blood's `redis` |
| `hyper_cron` | [Jobs that run at a time](cron.md) | Blood's `time` |
| `hyper_otel` | [Traces and metrics](http-plugins.md#traces-and-metrics) | Blood's `otel` and `metrics` |

Add the lines of the packages that you use to `deps` and `grants`, then run `blood pkg lock`:

```rust
deps: [
    Dep {
        name: "hyper_peers"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.8.0", path: "pkg/hyper_peers" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        allow_ffi: true
    }
    Dep {
        name: "hyper_sqlite"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.8.0", path: "pkg/hyper_sqlite" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_redis"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.8.0", path: "pkg/hyper_redis" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_cron"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.8.0", path: "pkg/hyper_cron" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
]
grants: [
    Grant { source: .Blood, via: ["hyper_sqlite", "bsqlite"], caps: [.Clock, .Fs, .Random, .Stdio] }
    Grant { source: .Blood, via: ["hyper_redis", "redis"], caps: [.Clock, .Fs, .Net, .Random] }
    Grant { source: .Blood, via: ["hyper_cron", "time"], caps: [.Fs] }
]
```

- An app with `hyper_peers` or `hyper_awslc` has the line `ffi: Ffi {}`, because its `main` provides C code.
- All of them have to name the same tag as `hyper`.
- The list in `caps` is the one of `hyper`. Blood wants it there, because each of these packages passes it on to `hyper`.

## Updates

Each release is a tag, and the [releases on GitHub](https://github.com/tunnckoCoreHQ/hyper-blood/releases) list them. To update, write the new tag into the line of `hyper` and into the lines of the packages beside it, then run `blood pkg lock`. Blood refuses two commits of one repo.

For the newest commit and not a release, write `branch: "master"` in place of the tag in all of these lines. `blood pkg update` then takes the newest commit of the branch, for all of them together.

## NixOS

The repo has a flake with both tools. It works in a checkout of the repo, and in any folder:

```sh
nix develop github:tunnckoCoreHQ/hyper-blood
```

The first run takes about a minute. The flake patches Blood for NixOS, and the patched binary builds its standard library once. Nix keeps the result, so every later run and every other checkout starts at once.
