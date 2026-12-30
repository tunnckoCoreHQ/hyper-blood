---
description: How to add Hyper to a Blood project
---

# Install

You need [Blood](https://blood-lang.org) 0.0.28 and Clang 16 or newer.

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
    deps: [
        Dep {
            name: "hyper"
            source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.7.0", path: "pkg/hyper" }
            caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "tls", source: .Blood, caps: [.Fs] }
    ]
    grants: [
        Grant { source: .Blood, via: ["hyper", "http", "schedule"], caps: [.Clock] }
        Grant { source: .Blood, via: ["hyper", "http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

Then pin the exact versions in `package.lock`:

```sh
blood pkg lock
```

`blood pkg add github:tunnckoCoreHQ/hyper-blood --path pkg/hyper --tag v0.7.0` prints the same lines for a project that you already have. It changes no file, because each access needs your approval. Put the line after `manifest:` into `deps`, and the lines after `grants:` into `grants`.

Blood checks the whole package, so every app allows all that `hyper` can do. `.Env` is for [the configuration](config.md) and [the command line](cli.md), `.Stdio` for the command line and for [the reason of a failed start](server.md#when-the-start-fails), `.Process` for the signals that stop the server, and `.Scheduler` for the [workers](server.md#slow-operations). The package has no C code.

The grants are for what Blood's `http` brings. The `Dep` lines for `http` and `tls` are for your own code: Blood refuses a name such as `http.Response` or `tls.Unaudited` without them.

## The first run

Put the code of [`examples/shelf/main.blood`](https://github.com/tunnckoCoreHQ/hyper-blood/blob/master/examples/shelf/main.blood) into `main.blood`, then test it and start it:

```sh
blood test
blood run shelf.main -- serve
curl http://127.0.0.1:8080/books
```

## A layer for outgoing calls

An app that calls other servers provides a layer for TLS beside its HTTP client. These need one: a sign-in at [a provider](oauth-sign-in.md), [the keys of an issuer](jwt.md), the store in [Redis](store.md#redis), and every `http.Client` of your own.

```rust
provide { tls.Unaudited, http.Client.Host, BooksInMemory, Books.App } { hyper.serve(8080)? }
```

- `http.Client.Host` has everything of `std.sys.Host` and the client.
- `tls.Unaudited` is the TLS of Blood. As its name says, nobody has audited it.
- `tls.Disabled` refuses every TLS connection. It is for an app that only speaks plain text, such as to a Redis server on the same machine.

An app without outgoing calls provides neither. [HTTPS of the server](server.md#https), [the proxy](http-plugins.md#proxy), [traces](http-plugins.md#traces-and-metrics) and [the command line](cli.md) bring the TLS of Blood themselves.

## The packages beside it

What needs more rights is in a package of its own, so an app approves only what it uses:

| Package | What it has | What it needs |
| --- | --- | --- |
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
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.7.0", path: "pkg/hyper_peers" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        allow_ffi: true
    }
    Dep {
        name: "hyper_sqlite"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.7.0", path: "pkg/hyper_sqlite" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_redis"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.7.0", path: "pkg/hyper_redis" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_cron"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.7.0", path: "pkg/hyper_cron" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
]
grants: [
    Grant { source: .Blood, via: ["hyper_sqlite", "bsqlite"], caps: [.Clock, .Fs, .Random, .Stdio] }
    Grant { source: .Blood, via: ["hyper_redis", "redis"], caps: [.Clock, .Fs, .Net, .Random] }
    Grant { source: .Blood, via: ["hyper_cron", "time"], caps: [.Fs] }
]
```

- An app with `hyper_peers` also has the line `ffi: Ffi {}` beside its `name`, because its `main` provides `std.os.Libc`.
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
