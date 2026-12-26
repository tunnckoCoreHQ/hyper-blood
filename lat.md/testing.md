# Testing

The test kit in `pkg/hyper/testing` sends requests in memory and reads the spec. The page for users is [[docs/guide/testing.md]].

## The check against the spec

One function, `breaches`, says whether a reply is one that the spec promises. The layer `SpecCheck` and the fuzzer both use it, so they cannot disagree.

- `hyper.App.spec` describes the API and not its plugins. So `SpecCheck` belongs right after the API, and the fuzzer has the option `allow` for the statuses of plugins.
- The refusals of the core, such as `401 unauthorized`, are in no operation. The check asks `Endpoint.all_failures`, as every output does.

## The visitor

[[pkg/hyper/testing/visitor.blood]] stands around the app of a test and gives a request the caller and the address that a plugin and a socket would have found. So no app needs a layer for tests that believes a header, and nobody can provide one by mistake.

It keeps no time for its cookies. A test that moves the clock then sees whether the server refuses the old session, and not whether the browser forgot it.

## What stays open

[[pkg/hyper/testing/open.blood]] plays the callers of WebSockets and event streams, without a server.

The hub, the plugins and the `Sockets` of the app are the real ones, because a hub that a test writes for itself shows only what the author believed. The answer in memory cannot say what it waits for, so a layer around the app takes it from the context, with the function that the server uses too.

## The fuzzer

It makes input from the description, and the server reads it with the codec and the checks. So it also proves that the derive writes a description that agrees with the code.

- Valid input that is refused is a finding only when the generator is sure. A pattern without an example, an unknown format and a rule that is a function make it unsure.
- The spec says which scopes an operation asks for, so the fuzzer makes its caller. Before that, a run without credentials got `401` everywhere and was clean. An operation that no request got into is therefore a finding.
- The hostile headers go out without that caller, because the auth plugins read no credential when somebody is known already.
- A runtime trap ends the process, so no code can report it. The test runner names the place of the trap, and the seed sends the same requests again.
- It also sends hostile headers, because the plugins read those and no spec describes them. Only a `5xx` or a trap is a finding there. [[pkg/hyper/testing/hostile.blood]] lists the headers, and a plugin that reads a new one adds it.
- The number of the seed decides every request, so a finding comes back with `--seed`.

## The supervisor

A test of Blood cannot start itself again, so [[bench/crash/check.sh]] checks the supervisor with real processes, and CI runs it. The rules for a restart are a function without processes, and have tests in Blood.

For the same reason, [[bench/start/check.sh]] starts a program that fails in each way, and compares what the user reads.

The script `bench/crash.ts` counts the requests that a trap costs. Its load must stay well below what the 8 workers can do, or it measures the wait for a worker.

## A store that dies

`StoreSwitch` in [[pkg/hyper/testing/store.blood]] wraps a store and fails on demand, so each plugin has a test for a dead store without a store of its own.

The switch is an entry of the store inside, so an operation can turn the store off in the middle of a request. That moment had no test before, and a webhook then ran twice.

## Assertions return nothing

Each `expect_` returns nothing, so a test with many checks names the reply. A check that lends the reply for the next one cannot be the last line of a `provide` block, because Blood takes that line as the value of the block.

## The benchmark

The script `bench/run.ts` measures over sockets, and `bench/http/in_memory.blood` measures one request without them. Both are needed, because the kernel hides the cost of `hyper` in a small request.

- The load is the unchanged load process of Hyper, so the numbers compare with the ones that Hyper publishes.
- The load and the servers share the CPUs. So the CPU time of the servers for one request says more than the requests per second when two rows are close.
- `hyper` and `pkg/http` alone have a program each, so the size of a binary counts only its own library. The rows of `hyper` are modes of one program.
- The load of Hyper does not time a request, and a latency under full load only says how long the queue is. So `bench/latency.ts` measures it at a fixed rate that every row can take. A request that has to wait for its connection counts from the moment when it was due.
- Other programs falsify a measurement in both directions. So the runner counts the CPU time of all other processes, and it repeats a measurement when they used more than 5% of the CPUs.
