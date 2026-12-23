# HTTP plugins

Each one is a folder of `pkg/hyper` with a layer `Plugin` that takes a `Config`. This page gives the reasons that their code cannot show.

## A bad config stops the start

A plugin compiles its config in a step of its layer, and that step fails with `hyper.BadConfig` from [[pkg/hyper/plugin.blood]]. The program then ends before it serves a request, so an unsafe setting never runs.

## Compression and BREACH

The attack needs a page of another site that makes the browser of a victim send requests with the victim's credentials. Only a cookie and basic auth go along without the page knowing them.

So [[pkg/hyper/compress/compress.blood]] skips a request that carries one of the two, and compresses for a bearer token. The operation decides otherwise with `@hyper.meta(compress: "always")`. An answer that is the same for every caller, such as a file, sets the variable `hyper.compress.PUBLIC`.

## The 304 keeps its headers

RFC 9110 asks for a few headers on a `304`. The plugin sends all that the `200` had, because the caller updates its stored copy with them, and `pkg/http` would otherwise add `Content-Type: text/plain`.
