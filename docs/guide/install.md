---
description: How to add Hyper to an app, and what each package may do
---

# Install

You need [Blood](https://blood-lang.org) 0.0.30 and Clang 16 or newer. On [NixOS](#nixos), one command has both.

```sh
blood new shelf
cd shelf
blood pkg add schedule --caps Clock
blood pkg add tls --caps Fs
blood pkg add tls.io --caps Fs,Net
blood pkg add http --caps Clock,Fs,Net,Process,Random,Scheduler
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper \
  --caps Clock,Env,Fs,Net,Process,Random,Scheduler,Stdio
```

For an app that you have, leave out the first two lines. Each command writes `package.blood` and `package.lock`, and `--caps` names [what the package may do](#what-you-approve).

Keep the order. `hyper` needs Blood's `http`, and `http` needs the three packages before it. `blood pkg add` takes one package at a time, and changes nothing while a package that it brings along still waits for your approval.

## The first app

Put this into `main.blood`. When your app has another name than `shelf`, keep the `namespace` line that `blood new` wrote.

```rust
namespace shelf

@derive(hyper.Schema)
pub struct Book { pub id: u64, pub title: str }

@derive(hyper.Api)
pub shareable service Books {
    /// Every book.
    @hyper.get(path: "/books")
    fn list() -> Vec<Book>
}

pub layer BooksLive: Books {
    fn list() -> Vec<Book> { [Book { id: 1, title: "Dune" }, Book { id: 2, title: "Emma" }] }
}

pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, BooksLive, Books.App, hyper.openapi.Serve(hyper.openapi.Options {}) } { hyper.serve(8080)? }
}
```

```sh
blood run
```

Then ask it from another terminal:

```sh
curl http://127.0.0.1:8080/books
```

```json
[{"id":1,"title":"Dune"},{"id":2,"title":"Emma"}]
```

The page for people is at http://127.0.0.1:8080/docs. [Define an API](api.md) goes on from here.

## AWS-LC

A new app speaks plain HTTP, and signs nothing. Add AWS-LC when it gets HTTPS, a sign-in, webhooks or tokens, or calls another service over HTTPS. [The page on the cryptography](cryptography.md) says what needs it. It is C code, which `--allow-ffi` allows, and the first build downloads it. There is none for musl.

```sh
blood pkg add crypto.awslc --caps Random --allow-ffi
blood pkg add tls.awslc --caps Fs,Random --allow-ffi
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper_awslc --caps Fs,Random --allow-ffi
```

`main` then provides `hyper_awslc.Live`, as the other pages show. When a function other than `main` or a test provides it, add the line `ffi: Ffi {}` below `entry` in `package.blood`.

Add `crypto` when your own code names `crypto.Crypto`. To go without the C code, add only `crypto`, and write `hyper.Unaudited` where the pages write `hyper_awslc.Live`.

```sh
blood pkg add crypto
```

## The packages beside it

What needs more rights is in a package of its own, so an app approves only what it uses. Each one comes after the commands for `hyper`, and has to name the same tag. Most have the same `--caps` as `hyper`, because they pass these rights on to it.

### SQLite

[The store in a SQLite file](store.md#sqlite), with Blood's `bsqlite`:

```sh
blood pkg add bsqlite --caps Clock,Fs,Random,Stdio
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper_sqlite --caps Clock,Env,Fs,Net,Process,Random,Scheduler,Stdio
```

### Redis

[The store in Redis](store.md#redis), with Blood's `redis`:

```sh
blood pkg add redis --caps Clock,Fs,Net,Random
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper_redis --caps Clock,Env,Fs,Net,Process,Random,Scheduler,Stdio
```

### Cron jobs

[Jobs that run at a time](cron.md), with Blood's `time`:

```sh
blood pkg add time --caps Fs
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper_cron --caps Clock,Env,Fs,Net,Process,Random,Scheduler,Stdio
```

### Traces and metrics

[OpenTelemetry and Prometheus](http-plugins.md#traces-and-metrics), with Blood's `otel`:

```sh
blood pkg add log --caps Clock,Env,Fs,Stdio
blood pkg add otel --caps Clock,Env,Random
blood pkg add otel.http --caps Clock,Env,Fs,Net,Process,Random,Scheduler,Stdio
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper_otel --caps Clock,Env,Fs,Net,Process,Random,Scheduler,Stdio
```

### The address of the caller

[The address from the socket](api.md#the-address-of-the-caller), with the C library:

```sh
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper_peers --caps Clock,Env,Fs,Net,Process,Random,Scheduler,Stdio --allow-ffi
```

This package needs one line that no command writes. Your `main` provides the C library itself, so add `ffi: Ffi {}` below `entry` in `package.blood`.

### Post-quantum tokens

[More algorithms](cryptography.md#post-quantum-tokens), with noble-blood. Run the three commands for [AWS-LC](#aws-lc) first. It needs a release of Hyper after 0.9.1.

```sh
blood pkg add github:tunnckoCoreHQ/noble-blood@v0.4.2 --path pkg/awslc --name noble_blood.awslc --allow-ffi
blood pkg add github:tunnckoCoreHQ/hyper-blood@v0.9.1 --path pkg/hyper_noble --caps Fs,Random --allow-ffi
```

## Updates

Each release is a tag, and the [releases on GitHub](https://github.com/tunnckoCoreHQ/hyper-blood/releases) list them. To update, write the new tag into the line of `hyper` in `package.blood` and into the lines of the packages beside it, then run `blood pkg lock`. Blood refuses two commits of one repo.

For the newest commit and not a release, write `branch: "master"` in place of the tag in all of these lines. `blood pkg update` then takes the newest commit of the branch, for all of them together.

## NixOS

The repo has a flake with both tools. It works in a checkout of the repo, and in any folder:

```sh
nix develop github:tunnckoCoreHQ/hyper-blood
```

The first run takes about a minute. The flake patches Blood for NixOS, and the patched binary builds its standard library once. Nix keeps the result, so every later run and every other checkout starts at once.

## What you approve

A package from outside gets nothing by default in Blood. The commands at the top write this `package.blood`, here with line breaks:

```rust
Package {
    name: "shelf"
    version: "0.1.0"
    entry: "shelf.main"
    deps: [
        Dep { name: "schedule", source: .Blood, caps: [.Clock] }
        Dep { name: "tls", source: .Blood, caps: [.Fs] }
        Dep { name: "tls.io", source: .Blood, caps: [.Fs, .Net] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep {
            name: "hyper"
            source: .Git { url: "https://github.com/tunnckoCoreHQ/hyper-blood.git", tag: "v0.9.1", path: "pkg/hyper" }
            caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
        }
    ]
}
```

Blood checks the whole package, so every app allows all that `hyper` can do. `.Env` is for [the configuration](config.md) and [the command line](cli.md), `.Stdio` for the command line and for [the reason of a failed start](server.md#when-the-start-fails), `.Process` for the signals that stop the server, and `.Scheduler` for the [workers](server.md#slow-operations). The package `hyper` has no C code.

Your own code can name each package in `deps`, such as `http.Response` or `tls.Disabled`.
