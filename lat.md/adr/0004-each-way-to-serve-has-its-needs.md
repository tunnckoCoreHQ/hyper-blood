# Each way to serve has its needs

An app starts with `hyper.serve`, `hyper.run`, `hyper.run_live`, `hyper.run_sockets` or `hyper.cli.run`, and `hyper.supervise` goes around one of them. They look like one function with options, and they stay apart.

## What was decided

Each function names in `needs` what the app must provide for it, and nothing else. So the compiler says what is missing, and an app without events never hears of a hub.

- `serve` needs no task pool. It is the first line that a new user writes, and it has no options. It stops as cleanly as the others.
- `run` adds the pool and the options.
- `run_live` adds the hub for events and the `hyper.Source` of bodies. `run_sockets` adds the WebSockets to that.
- `run_tls`, `run_live_tls` and `run_sockets_tls` add the TLS of the app. [[0006-main-names-the-cryptography]] says why they are apart.
- `hyper.cli.run` is the whole command line of a program, and its `serve` runs under the supervisor.
- `supervise` cannot be an option of `run`. The parent must not build the layers of the app, and `run` is called inside them. [[0003-a-child-serves]] has the reason.

## Why there is no single run

One `run` could look at the hub and choose the loop by itself. It would then need the hub, the source and the WebSockets from every app.

- Blood gives a service its `default` layer only when `main` lists that service in its own `needs`. A function that calls `run` inside `provide` gets no default. This was tried with Blood 0.0.22.
- So every app that calls `run` today would write four more names, for things that it does not use. The apps that would win are the few with an open answer.
- `run_live` and `run_sockets` as one function has the same cost: an app with events only would provide two layers for WebSockets.

When Blood fills in a default layer below `main`, this decision is worth another look.
