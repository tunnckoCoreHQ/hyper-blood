# Testing

The test kit in `pkg/hyper/testing` sends requests in memory and reads the spec. The page for users is [[docs/guide/testing.md]].

## The check against the spec

One function, `breaches`, says whether a reply is one that the spec promises. The layer `SpecCheck` and the fuzzer both use it, so they cannot disagree.

- `hyper.App.spec` describes the API and not its plugins. So `SpecCheck` belongs right after the API, and the fuzzer has the option `allow` for the statuses of plugins.
- The refusals of the core, such as `401 unauthorized`, are in no operation. [[pkg/hyper/testing/spec_check.blood]] lists them, and a new one in the core needs its line there.

## The fuzzer

It makes input from the description, and the server reads it with the codec and the checks. So it also proves that the derive writes a description that agrees with the code.

- Valid input that is refused is a finding only when the generator is sure. A pattern without an example, an unknown format and a rule that is a function make it unsure.
- A runtime trap ends the process, so no code can report it. The test runner names the place of the trap, and the seed sends the same requests again.
- The number of the seed decides every request, so a finding comes back with `--seed`.

## Assertions return nothing

Each `expect_` returns nothing, so a test with many checks names the reply. A check that lends the reply for the next one cannot be the last line of a `provide` block, because Blood takes that line as the value of the block.

## The benchmark

The script `bench/run.ts` measures over sockets, and `bench/in_memory.blood` measures one request without them. Both are needed, because the kernel hides the cost of `hyper` in a small request.

- The load is the unchanged load process of Hyper, so the numbers compare with the ones that Hyper publishes.
- The load and the servers share the CPUs. So the CPU time of the servers for one request says more than the requests per second when two rows are close.
- All servers are modes of one program, because Blood takes only the `entry` of a package as a program root.
