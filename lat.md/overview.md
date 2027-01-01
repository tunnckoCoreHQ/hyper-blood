# Overview

Hyper for Blood: one API definition gives a server, OpenAPI, MCP tools, a CLI and typed clients. It follows Hyper for Bun in behavior, and Blood in design.

## The parts

The folder `site` builds the landing page and the docs from `docs`. The other parts are what the repo ships.

| Part | What it is |
| --- | --- |
| `pkg/hyper` | The library. The core at the top level, and one folder for each plugin and output. |
| `pkg/hyper_awslc`, `pkg/hyper_noble`, `pkg/hyper_peers`, `pkg/hyper_sqlite`, `pkg/hyper_redis`, `pkg/hyper_cron`, `pkg/hyper_otel` | What needs more rights than the library, each in a package of its own. |
| `examples` | Small apps that run, with their tests. |
| `bench` | The benchmark against Hyper. Its numbers are in [[docs/guide/benchmarks.md]]. |
| `docs` | The documents for users and their agents. |
| `site` | The site, which publishes `docs` under `/docs`. |

### Why some layers are packages

Blood checks a whole package, so an app approves the rights of code that it never calls. A layer that brings the C library or a package with rights of its own is therefore not in `pkg/hyper`, unless most apps use it.

- The configuration and the command line need `.Env` and `.Stdio`. They stay, because most apps have both. The entry of the command line names each service and not `std.sys.Host`, which would add `.Tty`.
- A fetched package may use only its own name as namespace, so the names are `hyper_sqlite` and not `hyper.sqlite`.
- Each of these packages but `hyper_awslc` and `hyper_noble` passes the rights of `hyper` on to it. Blood wants them in both manifests and in the `Dep` of the app, so that list is long also for `hyper_peers`.
- The tests of the store layers are in `pkg/hyper`, because all layers pass the same ones. A `test_deps` may point back, and Blood does not fetch it for an app.

## The core

The core is small, and every output and plugin reads it. The decision is in [[0001-one-derived-definition]].

- [[pkg/hyper/schema.blood]] is the wire type of a value: its codec, its description and its checks.
- [[pkg/hyper/api.blood]] is the definition of an API, and [[pkg/hyper/derive_api.blood]] writes the code for it.
- [[pkg/hyper/spec.blood]] is the description that the outputs read. It also settles what an operation is: whether models can call it, whether it is shown, how it can refuse, and whether a success has a body. An output that reads the flags by itself forgets one of them.
- [[pkg/hyper/app.blood]] is the context of a request, the service that plugins wrap, and the bridge to `pkg/http`.
- [[pkg/hyper/problem.blood]] is every error on the wire.
- [[pkg/hyper/text.blood]] turns text into a typed value, for a path, a query, a form, the environment and the command line. One rule decides when a text is JSON, so a value that one of them takes is taken by all.
- [[pkg/hyper/validate.blood]] checks a JSON value against a description. The codec stops at the first problem, so the answer to a body that does not decode comes from here.
- [[pkg/hyper/client_ip.blood]] is the address of the caller.
- [[pkg/hyper/env.blood]] reads the configuration of an app from the environment.
- [[pkg/hyper/reply.blood]] is what holds for every answer. [[pkg/hyper/server.blood]] listens and stops.
- [[pkg/hyper/life.blood]] says when a server stops. Every loop asks it: the port with and without workers, and the loops of `pkg/http` through their ticker. A task that started before the signals were held took the signal and ended the process, so an app with cron or traces lost its open requests. `stoppable` holds them first. It is a block of the app and no option of `run`, because the task starts outside of `run`.
- A child of the supervisor has two marks: `HYPER_CHILD` in its environment, and `/./` in the path that it was started with. The first one alone went to every program that a child starts, and a server among them stopped at once.
- [[pkg/hyper/check.blood]] says everything that keeps an app from starting: a server, a test and `security` ask the same function. Each plugin says in `spec()` whom it needs around it. It names only orders that are wrong in every app, because a refusal for a matter of taste would stop an app that works.
- [[pkg/hyper/place.blood]] says where a server listens. `Serve` stays a flat list of fields, because `Serve { port: 3000 }` is what most apps write. The file turns it into a port, a port with TLS or a Unix socket, and refuses what does not fit together. Before that, a `key` without a `cert` served plain HTTP.
- [[pkg/hyper/supervisor.blood]] runs the server in child processes. The decision is in [[0003-a-child-serves]].
- [[pkg/hyper/crew.blood]] runs the threads behind a port, and [[pkg/hyper/workers.blood]] has what a worker does with a request.
- [[pkg/hyper/challenge.blood]] writes the header `WWW-Authenticate`, and no plugin does. A plugin that wrote it for itself saw only the answer of the plugins inside of it, so the order decided which ways to sign in a caller learned about. Now each plugin puts its challenge into the spec, and the last step of an answer reads all of them.
- [[pkg/hyper/request_writer.blood]] writes the request of an operation from the values of its parameters, for the MCP tools and the CLI. It knows what each place can hold: a slash or `..` in a segment, a line break in a header, a semicolon in a cookie. The generated clients cannot use it, because each has it in its own language.
- [[pkg/hyper/turn.blood]] runs one request through the app and settles what becomes of an answer that stays open. The operation asks for it in the context, and the response beside it looks like a complete and empty one. So each server calls this file with what it can keep open, and a plugin asks `Ctx.is_whole`. Before that, a body in parts went out empty with `200` from a server that cannot send it, and the cache kept the empty one.
- [[pkg/hyper/live.blood]] keeps an answer open, for events and for a body in parts.
- [[pkg/hyper/socket_wire.blood]] is one WebSocket without its socket and without a clock: bytes and times go in, messages and bytes come out. So the ping, the silence, the full queue and the close have tests that need no time and no network. The loop below only moves bytes.
- [[pkg/hyper/socket.blood]] runs the WebSockets in a task beside the server, because a connection that `pkg/http` hands over leaves its loop. `SocketHub` is what an app calls, and `hyper.internal.SocketLane` is what the server and that task pass to each other. One layer is both, so an app provides one. They pass on the socket itself and not its number: to make a socket of a number, Blood wants `std.os.Libc`, and then every app with WebSockets would allow C code.

### Why a start says its reason itself

Blood prints only the name of an error that leaves `main`. So [[pkg/hyper/stopped.blood]] writes the reason to standard error where the error begins, and has the text of each error in one place.

- An error type cannot do it. Blood asks no trait of it and prints a name that is fixed when it compiles. `std.dbg` needs no service, but a release build leaves it out and a fetched package may not call it.
- So a layer that can refuse its config needs `std.sys.Stdio`. Blood lets no library provide that by itself. `std.sys.Host` has it, and the `caps` had it before.
- A plugin says it and not `main`, because nothing of ours runs after a layer failed. Each error is written once, where it begins, and what passes it on is silent.
- What an operation can call for each request writes nothing: `hyper.circuit.Config.check`, a store that is open, and the functions of JOSE for one key or token.
- `hyper.shown` decides whether a text can hold a secret. The error of the package `redis` quotes the part of the URL that it could not read, and a password with a slash stands there. So the store does not pass that error on.
- A supervisor starts its other children when the first one is up. Before that, each child wrote the same reason.

[[bench/start/check.sh]] starts a real program for each kind of failure, because a test does not see what leaves `main`.

### The address of the socket

The server of `pkg/http` does not tell an app who connected. The layer `PeerNet` of [[pkg/hyper_peers/peers.blood]] therefore wraps the network of the server and notes the socket of each read and write.

That socket is the caller only while the first request of a connection arrives. A client can send several requests at once, and the later ones wait in the buffer while the server reads other sockets.

So [[pkg/hyper/peers.blood]] asks one time for each connection, when its first request arrives, and keeps the answer until the connection ends. Every request then asks by its connection.

- An earlier version did that only for workers. A route with `quick: true` behind a slow request got the address of another caller, and an IP filter believed it.
- The path with `io_uring`, without workers, has no connection to ask by. It answers each request right after its read on one thread, so the last socket is the caller there.
- It is not sound for TLS, where the server can answer from bytes that it already holds. So the address stays unknown there.

Outside this repo, `pkg/hyper` gets only what its `caps` and the app both name, and Blood checks the whole package. Inside the workspace Blood does not check that, so a missing entry shows only in a project outside.

Blood refuses a library that provides `std.os.Libc` by itself, so the app grants it. Without that grant the address is unknown, and never a guess from a header.

### Three ways to serve

What the server has to do decides which loop of `pkg/http` turns it.

- A port without workers goes through `http.serve_with`, which uses `io_uring` on Linux.
- A port with workers goes through [[pkg/hyper/crew.blood]], which turns a `http.Reactor` by itself, so that the threads can pass it on.
- TLS, a Unix socket and answers that stay open go through `http.BoundServer`, because only that one has them. `hyper.Source` belongs to one thread, and `pkg/http` keeps the TLS side of a reactor to itself. So these cannot pass on their sockets.

The first way was about 1.7 times as fast as the `epoll` way with signal support in a rough measurement. It does not watch signals, so `hyper.run` looks for one every 100 ms. Workers cannot use `io_uring`: that loop of `pkg/http` waits inside itself for each answer of the app, and has no place to hand a request over.

### Operations on workers

A slow operation must not stop the server, and a fast one must not pay for a second thread. On a port, all threads are alike and one of them has the sockets, the lead.

- The lead reads what came, lets go of the sockets, and runs the operations that were fast so far. Then it takes the sockets again and sends the answers.
- A watcher looks every millisecond. When the lead is in the same operation at two looks, a sleeping thread becomes the lead. The lead runs an operation only while such a thread is there.
- A route owes 32 fast runs before the lead takes it, and a slow run adds 64 to that. A thread that waits for a CPU looks like a slow operation. With a harder rule, three of seven servers on a busy machine went back to workers for most requests.
- The lead reads the clock for one run in eight. Where the kernel does not trust the TSC, reading it is a system call of more than a microsecond, and doing it for each run took back most of the gain in requests per second.
- An operation cannot run inside a turn of the reactor, because then nobody could take the sockets. So requests that a client sends at once on one connection are answered one per turn, and `quick: true` stays much faster for them.

Behind TLS, a Unix socket and answers that stay open, a `http.WorkerPool` runs the operations, and each one wakes two threads.

Blood lets only a `shareable service` cross to a thread, and every layer of it must have state that two threads can use. So `hyper.App`, each API and each service that a plugin needs are shareable. The compiler then finds a layer with unsafe state, and no test has to.

- One server for each core on the same port was the other way. It keeps a layer on one thread, but a slow operation still stops the connections of its server, and each server would have its own `store.Memory`.
- A worker cannot upgrade a connection, and an event can get lost when a worker subscribes. So a route with `stream: true` stays on the thread of the sockets.
- A plugin lists its paths in [[pkg/hyper/own_paths.blood]], which sends them to a worker. A route that a plugin adds to the router by itself would run on the thread of the sockets. The builder of `pkg/http` does not list its routes, so the start cannot name it. The server answers `500` there instead, also to the first request that a developer sends.
- `quick: true` is the promise of the app that an operation never waits. It runs inside the turn, so nobody can take over.
- A path without a route also goes to a worker, because a plugin such as the proxy can answer it slowly. `WkFront` adds a route for every path, and the worker then finds out again whether it is `404` or `405`.
- An app provides `std.tasks.PoolTasks` itself, because Blood refuses a library that starts threads on its own. `hyper.serve` stays without it, for the shortest start.

### No deadline for an operation

A caller of a slow operation could get `504` after a time while the operation goes on. The server leaves that out, because it would free the caller and not the worker: 8 operations that hang would still stop everything.

- A caller or a proxy that sets its own timeout gets the same result.
- The caller could not know whether the operation still changes something after the `504`.
- The worker pool of `pkg/http` has no early answer. The late answer of the operation would have to be told apart from the answer to the next request of that connection, and a mistake there gives one caller the data of another.
- The supervisor could end a child that hangs, but then every other request of that child is lost too.

So [[pkg/hyper/concurrency/concurrency.blood]] limits how many calls of one operation run at once. It is a plugin and not an option of the workers, because it needs only the route of a request.

### What was measured and left as it is

Each of these looked like a way to a faster library, and the numbers said no. The rows of the benchmark are in [[docs/guide/benchmarks.md]].

- **`io_uring` with workers: no.** It would need a change in `pkg/http`, as [[overview#Overview#The core#Three ways to serve]] says. Without pipelining there is little to win: `hyper.serve` with it answers 5% more JSON requests than a quick route of `hyper.run` without it.
- **The cost on top of `pkg/http`: no.** A request costs 0.1 to 0.25 µs more in memory, and about 22 µs with its socket. Only pipelining shows it, with 6%. It is time for checks that stay, and only reading parameters makes one more allocation.
- **The build: no.** In a first release build of `examples/shelf`, Clang took 33 of 44 seconds, and all derivers together 2. After one change, a build took 2.4 seconds with `--dev` and 3.9 with `--release`.
- **The size: no.** The client generators are a fifth of the code of `examples/shelf`, and the command `clients` needs them. With `--opt s` the benchmark program is 15% smaller, and answers a request 6 to 10% slower in memory.
- **The memory: no.** One idle server takes 4 to 5 MB, and one under load 6 to 8 MB.

### Who brings the cryptography

The app does, with one name for `crypto.Crypto` and `tls.Tls`. The decision is in [[0006-main-names-the-cryptography]].

- A TLS layer takes back only the handles that it gave out. So nothing in the library provides one, and least of all for one connection.
- A session makes its CSRF token when it is loaded, and a page only reads it. Else each layer that shows a form would need `crypto.Crypto`, and its package a line for it.
- A layer can fail at any operation. A tag that cannot be made refuses the request and never compares with an empty text.

## GraphQL is not an output

[[examples/graphql/main.blood]] mounts graphql-blood on one route of an app, and both read the same service. No package of this repo depends on it, so only an app that wants GraphQL fetches it.

- The spec has no relations between types. A GraphQL schema made from it would only pick fields and ask several operations at once. The walk from a book to its author needs a service that says so, and `@derive(graphql.Api)` of graphql-blood already reads one.
- Its derive knows `i32` and no 64-bit integer. It takes no doc comments and no rules of `hyper.Schema`.
- A resolver calls the service and not the operation. So `auth`, `scopes` and a rate limit of a route do not hold there, and the app checks the caller in the resolver.
- Its limits count the query and not the answer. Twenty books of one author, asked in a circle of four steps, made 68 MB from one short query. The example therefore counts the books of a request.

## Limits of Blood

Blood is pre-alpha, and some of its limits shape this library.

- A runtime trap ends the process, and no plugin can catch it. So input goes through checked operations, and [[0003-a-child-serves|a supervisor]] starts the server again.
- A closure cannot be stored, so a plugin is a layer and not a function in a list.
- The cryptography is unaudited, also the code around AWS-LC, and the README says so. [[0006-main-names-the-cryptography]] says what runs where.
