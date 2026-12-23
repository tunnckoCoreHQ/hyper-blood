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
            caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio, .Tty]
            allow_ffi: true
        }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["hyper", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
        Grant { via: ["hyper", "redis"], caps: [.Clock, .Fs, .Net, .Random] }
        Grant { via: ["hyper", "schedule"], caps: [.Clock] }
        Grant { via: ["hyper", "time"], caps: [.Fs] }
        Grant { via: ["hyper", "tls"], caps: [.Fs] }
        Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

Then pin the exact versions in `package.lock`:

```sh
blood pkg lock
```

`blood pkg add github:tunnckoCoreHQ/hyper-blood --path pkg/hyper --branch master` prints the same lines for a project that you already have. It changes no file, because each access needs your approval. Put the line after `manifest:` into `deps`, and the lines after `grants:` into `grants`.

Blood checks the whole package, so every app has to allow all of it. `.Env` and `.Tty` are for [the configuration](config.md) and [the command line](cli.md). `allow_ffi` is for `hyper.SocketPeers`, which asks the C library for the [address of the caller](api.md#the-address-of-the-caller).

## The first run

Put the code of [`examples/todos/main.blood`](https://github.com/tunnckoCoreHQ/hyper-blood/blob/master/examples/todos/main.blood) into `main.blood`, then test it and start it:

```sh
blood test
blood run todos.main -- serve
curl http://127.0.0.1:8080/todos
```

## Updates

`blood pkg update hyper` takes the newest commit of the branch. Nothing else moves the version in `package.lock`.

## NixOS

The repo has a flake with both tools. It works in a checkout of the repo, and in any folder:

```sh
nix develop github:tunnckoCoreHQ/hyper-blood
```

Blood accepts its standard library only from the exact released binary, so the flake does not patch it. NixOS runs that binary through `programs.nix-ld.enable = true`.
