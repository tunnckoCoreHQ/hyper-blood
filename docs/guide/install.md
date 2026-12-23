---
title: Install
description: How to add Hyper to a Blood project
---

# Install

You need [Blood](https://blood-lang.org) 0.0.19 and Clang 16 or newer.

```sh
blood pkg add github:tunnckoCoreHQ/hyper-blood --path pkg/hyper --branch master
```

Paste the lines it prints into `package.blood`, then run `blood pkg lock`.

## NixOS

The repo has a flake with both tools. It works in a checkout of the repo, and in any folder:

```sh
nix develop github:tunnckoCoreHQ/hyper-blood
```

Blood accepts its standard library only from the exact released binary, so the flake does not patch it. NixOS runs that binary through `programs.nix-ld.enable = true`.
