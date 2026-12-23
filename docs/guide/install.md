---
title: Install
description: How to add Hyper to a Blood project
---

# Install

You need [Blood](https://blood-lang.org) 0.0.19 and Clang 16 or newer.

```sh
blood new todos
cd todos
```

Replace `package.blood` with this one. A package from outside gets nothing by default in Blood, so the file names each access:

```rust
Package {
    name: "todos"
    version: "0.1.0"
    entry: "todos.main"
    deps: [
        Dep {
            name: "hyper"
            source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", branch: "master", path: "pkg/hyper" }
            caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        }
    ]
    grants: [
        Grant { via: ["hyper", "http"], caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["hyper", "http", "schedule"], caps: [.Clock] }
        Grant { via: ["hyper", "tls"], caps: [.Fs] }
        Grant { via: ["hyper", "http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

Then pin the exact versions in `package.lock`:

```sh
blood pkg lock
```

`blood pkg add github:tunnckoCoreHQ/hyper-blood --path pkg/hyper --branch master` prints the same lines for a project that you already have. It changes no file, because each access needs your approval. Put the line after `manifest:` into `deps`, and the lines after `grants:` into `grants`.

Blood checks the whole package, so every app allows all that `hyper` can do. `.Env` is for [the configuration](config.md) and [the command line](cli.md), `.Stdio` for the command line, `.Process` for the signals that stop the server, and `.Scheduler` for the [workers](server.md#slow-operations). The package has no C code.

The grants are for Blood's `http` and what it brings. Your code can use `http` without a `Dep` of its own.

## The first run

Put the code of [`examples/todos/main.blood`](https://github.com/tunnckoCoreHQ/hyper-blood/blob/master/examples/todos/main.blood) into `main.blood`, then test it and start it:

```sh
blood test
blood run todos.main -- serve
curl http://127.0.0.1:8080/todos
```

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
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", branch: "master", path: "pkg/hyper_peers" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        allow_ffi: true
    }
    Dep {
        name: "hyper_sqlite"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", branch: "master", path: "pkg/hyper_sqlite" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_redis"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", branch: "master", path: "pkg/hyper_redis" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_cron"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", branch: "master", path: "pkg/hyper_cron" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
]
grants: [
    Grant { via: ["hyper_sqlite", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
    Grant { via: ["hyper_redis", "redis"], caps: [.Clock, .Fs, .Net, .Random] }
    Grant { via: ["hyper_cron", "time"], caps: [.Fs] }
]
```

- An app with `hyper_peers` also has the line `ffi: Ffi {}` beside its `name`, because its `main` provides `std.os.Libc`.
- All of them have to be at the same commit as `hyper`. When you add one later, run `blood pkg update` first.
- The list in `caps` is the one of `hyper`. Blood wants it there, because each of these packages passes it on to `hyper`.

## Updates

`blood pkg update` takes the newest commit of the branch, for `hyper` and the packages beside it together. Blood refuses two commits of one repo. Nothing else moves the version in `package.lock`.

## NixOS

The repo has a flake with both tools. It works in a checkout of the repo, and in any folder:

```sh
nix develop github:tunnckoCoreHQ/hyper-blood
```

Blood accepts its standard library only from the exact released binary, so the flake does not patch it. NixOS runs that binary through `programs.nix-ld.enable = true`.
