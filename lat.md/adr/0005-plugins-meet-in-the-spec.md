# Plugins meet in the spec

A plugin often needs to know something about another one: that somebody signs in with a password too, or that a proxy tells the address. It asks the spec for that, and never the other plugin.

## What was decided

Each plugin adds what it knows in `spec()`, and one place in the core draws the conclusion.

- `add_challenge` is how a caller signs in with this plugin. [[pkg/hyper/challenge.blood]] writes the header `WWW-Authenticate` from all of them.
- `needs_after`, `never_before` and `needs_address_of_caller` are what a plugin needs around it. [[pkg/hyper/check.blood]] refuses the start.
- `OwnPaths.guard_themselves` says that the paths of a plugin find out by themselves who sent a form. The sessions then ask for no CSRF token there.
- `store.note_memory` says that a plugin keeps something in the memory of its process, so several children need another store.

A plugin that has to say something during a request uses a function of `Ctx`, such as `deny`. The core then writes the answer.

## Why not in the answer

Every plugin sees the answer of the ones inside of it, so each one could look at a header and add its part.

Five plugins did that with `WWW-Authenticate`. Each needed a rule for a header that is there already, and no plugin could see the ones outside of it. So the order in `provide` decided what a caller learned.

## Why not a list in the core

A table of all plugins with their ranks would be shorter to read. A plugin of an app is not in it, and every new plugin changes it. The packages `hyper_peers` and `hyper_redis` stand outside of the core, and the core must not know them.

## What it costs

The spec has fields that no output shows. A plugin that forgets to say something is wrong without a message, as it was before.

The spec is built from the inside to the outside, so a plugin sees only what is inside of it. A need for something further out stays open in the spec until the other one comes, and `check_app` finds the ones that nobody met.
