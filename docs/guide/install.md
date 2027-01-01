---
description: How to start an app with Hyper, and how to add it to one that you have
---

# Install

You need [Blood](https://blood-lang.org) 0.0.30 and Clang 16 or newer. On [NixOS](#nixos), one command has both.

## A new app

```sh
blood new shelf
cd shelf
curl -fsSO https://nightly.hyper-blood.wgw.lol/new/main.blood
curl -fsS https://nightly.hyper-blood.wgw.lol/new/package.blood | sed "s/APP/$(basename "$PWD")/" > package.blood
blood pkg lock
blood run
```

Then ask it from another terminal:

```sh
curl http://127.0.0.1:8080/books
```

```json
[{"id":1,"title":"Dune"},{"id":2,"title":"Emma"}]
```

The page for people is at http://127.0.0.1:8080/docs, and `blood test` runs the test of the app.

The two files take the place of the ones that `blood new` made. `main.blood` is [the API](api.md), and you change it from here. `package.blood` names the release of Hyper and [what it may do](#what-you-approve), so read it before you run the app. It takes the name of your folder in place of `APP`. The code is in `namespace app`, which works for an app of any name.

## An app that you have

```sh
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper
```

Blood wants a person to approve each access, so this command changes no file. It prints the lines that are missing in your `package.blood`:

```text
pkg: authority approval required (no files modified)
  transitive dependency 'http' (via hyper -> http) requires caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler]
    grants:   Grant { via: ["hyper", "http"], source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
  direct dependency 'hyper' requires caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    manifest: Dep { name: "hyper", source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper" }, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
```

The output goes on with three more grants. Paste the line after `manifest:` into `deps`, paste each line after `grants:` into `grants`, and run `blood pkg lock`.

Your own code can then name `hyper`. To name `http.Response` or `tls.Disabled` too, take the `Dep` lines of `http` and `tls` from [the file below](#what-you-approve), and delete the two grants whose `via` ends in `"http"` or `"tls"`. Blood refuses a package that is in both lists.

## What you approve

A package from outside gets nothing by default in Blood. This is the `package.blood` of the new app, with each access that it gives:

```rust
Package {
    name: "APP"
    version: "0.1.0"
    entry: "app.main"
    deps: [
        Dep {
            name: "hyper"
            source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper" }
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

Blood checks the whole package, so every app allows all that `hyper` can do. `.Env` is for [the configuration](config.md) and [the command line](cli.md), `.Stdio` for the command line and for [the reason of a failed start](server.md#when-the-start-fails), `.Process` for the signals that stop the server, and `.Scheduler` for the [workers](server.md#slow-operations). The package `hyper` has no C code.

The `Dep` lines for `http` and `tls` are for your own code: Blood refuses a name such as `http.Response` without them. The two grants are for what Blood's `http` brings.

## AWS-LC

A new app speaks plain HTTP, and signs nothing. Add AWS-LC when it gets HTTPS, a sign-in, webhooks or tokens, or calls another service over HTTPS. [The page on the cryptography](cryptography.md) says what needs it. It is C code, and the first build downloads it. There is none for musl.

Add the line `ffi: Ffi {}` below `entry`, add these lines to `deps` and `grants`, and run `blood pkg lock`:

```rust
deps: [
    Dep {
        name: "hyper_awslc"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper_awslc" }
        caps: [.Fs, .Random]
        allow_ffi: true
    }
    Dep { name: "crypto", source: .Blood }
]
grants: [
    Grant { source: .Blood, via: ["hyper_awslc", "crypto.awslc"], caps: [.Random], allow_ffi: true }
    Grant { source: .Blood, via: ["hyper_awslc", "tls.awslc"], caps: [.Fs, .Random], allow_ffi: true }
]
```

`main` then provides `hyper_awslc.Live`, as the other pages show. The line for `crypto` is for your own code, when it names `crypto.Crypto`.

To go without the C code, add only that line, and write `hyper.Unaudited` where the pages write `hyper_awslc.Live`.

## The packages beside it

What needs more rights is in a package of its own, so an app approves only what it uses:

| Package | What it has | What it needs |
| --- | --- | --- |
| `hyper_awslc` | [Cryptography and TLS from AWS-LC](cryptography.md) | C code of AWS, and a download |
| `hyper_noble` | The same, and [post-quantum tokens](cryptography.md#post-quantum-tokens) | The same, and noble-blood |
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
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper_peers" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        allow_ffi: true
    }
    Dep {
        name: "hyper_sqlite"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper_sqlite" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_redis"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper_redis" }
        caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    }
    Dep {
        name: "hyper_cron"
        source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper_cron" }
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
